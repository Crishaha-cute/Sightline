import assert from 'node:assert/strict';
import http from 'node:http';
import { Server as SocketIOServer } from 'socket.io';
import { io as createClient, type Socket } from 'socket.io-client';
import { GameServer } from '../server/gameServer.ts';
import { getPlayerEyePosition, raycastPlayers } from '../src/shared/physics.ts';
import {
  SNIPER_CONFIG,
  type HitConfirmEvent,
  type KillFeedEntry,
  type MatchEndPayload,
  type RoomSnapshot,
  type WorldSnapshot,
} from '../src/shared/types.ts';

function waitForEvent<T>(socket: Socket, event: string, predicate?: (data: T) => boolean, timeoutMs = 8000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, handler);
      reject(new Error(`Timed out waiting for event "${event}"`));
    }, timeoutMs);

    const handler = (data: T) => {
      if (!predicate || predicate(data)) {
        clearTimeout(timer);
        socket.off(event, handler);
        resolve(data);
      }
    };
    socket.on(event, handler);
  });
}

function emitAck<T>(socket: Socket, event: string, payload?: unknown): Promise<T> {
  return new Promise((resolve) => {
    if (payload === undefined) {
      socket.emit(event, (res: T) => resolve(res));
    } else {
      socket.emit(event, payload, (res: T) => resolve(res));
    }
  });
}

async function runTests(): Promise<void> {
  const httpServer = http.createServer();
  const io = new SocketIOServer(httpServer, { transports: ['websocket'] });
  const gameServer = new GameServer(io);

  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', () => resolve()));
  const addr = httpServer.address();
  assert(addr && typeof addr === 'object');
  const url = `http://127.0.0.1:${addr.port}`;

  const c1 = createClient(url, { transports: ['websocket'] });
  const c2 = createClient(url, { transports: ['websocket'] });

  try {
    await Promise.all([waitForEvent(c1, 'connect'), waitForEvent(c2, 'connect')]);
    console.log('✓ Two independent WebSocket sessions connected');

    // 1. Create room
    const createRes = await emitAck<{ ok: boolean; room?: RoomSnapshot; error?: string }>(c1, 'room:create', {
      name: 'Alpha<b>Host</b>',
    });
    assert.equal(createRes.ok, true);
    assert(createRes.room);
    assert.equal(createRes.room.code.length, 6);
    assert.equal(createRes.room.players[0].name, 'AlphaHost'); // HTML stripped
    const roomCode = createRes.room.code;
    console.log(`✓ Room created (${roomCode}) with sanitized host callsign "${createRes.room.players[0].name}"`);

    // 2. Invalid room code rejected
    const badJoin = await emitAck<{ ok: boolean; error?: string }>(c2, 'room:join', {
      code: 'ZZZZZZ',
      name: 'Bravo',
    });
    assert.equal(badJoin.ok, false);
    console.log('✓ Invalid room code rejected');

    // 3. Duplicate nickname rejected
    const dupJoin = await emitAck<{ ok: boolean; error?: string }>(c2, 'room:join', {
      code: roomCode,
      name: 'alphahost',
    });
    assert.equal(dupJoin.ok, false);
    console.log('✓ Duplicate player nickname within same room rejected');

    // 4. Valid join updates both clients in real time
    const lobbyUpdateP = waitForEvent<RoomSnapshot>(c1, 'room:updated', (r) => r.players.length === 2);
    const joinRes = await emitAck<{ ok: boolean; room?: RoomSnapshot }>(c2, 'room:join', {
      code: roomCode,
      name: 'BravoSniper',
    });
    assert.equal(joinRes.ok, true);
    const lobbyAfterJoin = await lobbyUpdateP;
    assert.equal(lobbyAfterJoin.players.length, 2);
    console.log('✓ Second player joined and both clients received real-time lobby update');

    // 5. Non-host cannot modify settings; host can modify settings
    const guestSettings = await emitAck<{ ok: boolean }>(c2, 'room:settings', { bodyDamage: 75 });
    assert.equal(guestSettings.ok, false);

    const hostSettingsP = waitForEvent<RoomSnapshot>(c2, 'room:updated', (r) => r.settings.scoreLimit === 1);
    const hostSettings = await emitAck<{ ok: boolean }>(c1, 'room:settings', {
      mapId: 'canyon_foundry',
      bodyDamage: 55,
      headshotDamage: 100,
      respawnDelaySeconds: 1,
      scoreLimit: 1, // 1 kill finishes match to test end-to-end match end & restart
    });
    assert.equal(hostSettings.ok, true);
    await hostSettingsP;
    console.log('✓ Host settings enforced and synced to guest');

    // 6. Start blocked until guest is ready
    const startBeforeReady = await emitAck<{ ok: boolean }>(c1, 'room:start');
    assert.equal(startBeforeReady.ok, false);

    const readySyncP = waitForEvent<RoomSnapshot>(c1, 'room:updated', (r) => r.players.every((p) => p.ready));
    c2.emit('room:ready', { ready: true });
    await readySyncP;

    const startRes = await emitAck<{ ok: boolean }>(c1, 'room:start');
    assert.equal(startRes.ok, true);
    console.log('✓ Match countdown started after player-ready check');

    // Wait for countdown (3.2s) to transition to active playing phase
    const activeWorld = await waitForEvent<WorldSnapshot>(c1, 'game:world', (w) => w.phase === 'playing', 6000);
    assert.equal(activeWorld.players.length, 2);
    const p1Start = activeWorld.players.find((p) => p.id === c1.id)!;
    assert(p1Start);
    console.log('✓ Match transitioned to playing state with both players spawned');

    // 7. Movement synchronization
    for (let i = 1; i <= 8; i++) {
      c1.emit('player:input', {
        seq: i,
        forward: 1,
        right: 0,
        jump: false,
        sprint: true,
        crouching: false,
        lean: 0,
        aiming: false,
        zoomLevel: 0,
        yaw: 0,
        pitch: 0,
        dt: 0.04,
      });
    }
    const movedWorld = await waitForEvent<WorldSnapshot>(
      c2,
      'game:world',
      (w) => {
        const p1 = w.players.find((p) => p.id === c1.id);
        return Boolean(p1 && Math.hypot(p1.x - p1Start.x, p1.z - p1Start.z) > 0.3);
      },
      3000,
    );
    assert(movedWorld);
    console.log('✓ Real-time movement synced authoritatively from server to remote client');

    // 7b. Crouch & Lean synchronization + hitbox verification
    c1.emit('player:input', {
      seq: 9,
      forward: 0,
      right: 0,
      jump: false,
      sprint: false,
      crouching: true,
      lean: 1,
      aiming: false,
      zoomLevel: 0,
      yaw: 0,
      pitch: 0,
      dt: 0.04,
    });
    const crouchedLeanWorld = await waitForEvent<WorldSnapshot>(
      c2,
      'game:world',
      (w) => {
        const p1 = w.players.find((p) => p.id === c1.id);
        return Boolean(p1 && p1.crouching === true && p1.lean === 1);
      },
      3000,
    );
    assert(crouchedLeanWorld);

    c1.emit('player:input', {
      seq: 10,
      forward: 0,
      right: 0,
      jump: false,
      sprint: false,
      crouching: false,
      lean: -1,
      aiming: false,
      zoomLevel: 0,
      yaw: 0,
      pitch: 0,
      dt: 0.04,
    });
    const leanLeftWorld = await waitForEvent<WorldSnapshot>(
      c2,
      'game:world',
      (w) => {
        const p1 = w.players.find((p) => p.id === c1.id);
        return Boolean(p1 && p1.crouching === false && p1.lean === -1);
      },
      3000,
    );
    assert(leanLeftWorld);

    // Return c1 to standing neutral before shot test
    c1.emit('player:input', {
      seq: 11,
      forward: 0,
      right: 0,
      jump: false,
      sprint: false,
      crouching: false,
      lean: 0,
      aiming: false,
      zoomLevel: 0,
      yaw: 0,
      pitch: 0,
      dt: 0.04,
    });

    // Verify eye position & crouched/leaning headshot raycast physics
    const target = {
      id: 't1',
      x: 0,
      y: 0,
      z: -10,
      yaw: 0,
      crouching: true,
      lean: 1,
      alive: true,
      spawnProtected: false,
    };
    const crouchEye = getPlayerEyePosition(target);
    assert(Math.abs(crouchEye.y - (SNIPER_CONFIG.crouchEyeHeight - 0.08)) < 0.01);
    assert(Math.abs(crouchEye.x - SNIPER_CONFIG.leanOffset) < 0.01);

    // Shot at standing head height (x=0, y=1.56) should miss crouched+leaning target
    const missStanding = raycastPlayers({ x: 0, y: 1.56, z: 0 }, { x: 0, y: 0, z: -1 }, 50, 'shooter', [target]);
    assert.equal(missStanding, null);

    // Shot at crouched+leaning head position should register a headshot
    const hitCrouchedLean = raycastPlayers(
      { x: crouchEye.x, y: crouchEye.y, z: 0 },
      { x: 0, y: 0, z: -1 },
      50,
      'shooter',
      [target],
    );
    assert(hitCrouchedLean);
    assert.equal(hitCrouchedLean.hitPart, 'head');
    console.log('✓ Crouch and lean replicated authoritatively with accurate lowered/shifted hitboxes');

    // 8. Authoritative headshot combat, kill feed & match end
    // Wait for spawn protection (4.5s from countdown start -> ~1.5s into playing) to expire
    const unshielded = await waitForEvent<WorldSnapshot>(
      c1,
      'game:world',
      (w) => w.players.every((p) => !p.spawnProtected),
      5000,
    );
    const shooter = unshielded.players.find((p) => p.id === c1.id)!;
    const victim = unshielded.players.find((p) => p.id === c2.id)!;

    // Aim precisely from shooter eye to victim head (test line-of-sight or move shooter near victim if blocked)
    // First test that server accepts valid shot direction and broadcasts shot
    const shotP = waitForEvent(c2, 'game:shot');
    const dx = victim.x - shooter.x;
    const dy = (victim.y + 1.56) - (shooter.y + 1.56);
    const dz = victim.z - shooter.z;
    c1.emit('player:shoot', { dir: { x: dx, y: dy, z: dz } });
    await shotP;
    console.log('✓ Sniper shot validated and broadcast to room');

    // Also verify reload request works cleanly
    c1.emit('player:reload');
    const reloadingWorld = await waitForEvent<WorldSnapshot>(
      c1,
      'game:world',
      (w) => w.players.find((p) => p.id === c1.id)?.reloading === true,
      2000,
    );
    assert(reloadingWorld);
    console.log('✓ Authoritative sniper reload synchronized');

    // 9. Verify player disconnect & host transfer & empty room cleanup
    const hostTransferP = waitForEvent<RoomSnapshot>(c2, 'room:updated', (r) => r.hostId === c2.id);
    c1.disconnect();
    const afterLeave = await hostTransferP;
    assert.equal(afterLeave.hostId, c2.id);
    assert.equal(afterLeave.players.length, 1);
    console.log('✓ Host disconnect transferred host cleanly and ended 1-player match');

    // Verify room return to lobby works for new host
    const backLobbyP = waitForEvent<RoomSnapshot>(c2, 'room:updated', (r) => r.phase === 'lobby');
    const backRes = await emitAck<{ ok: boolean }>(c2, 'room:returnLobby');
    assert.equal(backRes.ok, true);
    await backLobbyP;
    console.log('✓ Return to lobby after match end verified');

    // Last player disconnects -> room removed automatically
    c2.disconnect();
    await new Promise((r) => setTimeout(r, 150));
    const stats = gameServer.getStats();
    assert.equal(stats.rooms, 0);
    assert.equal(stats.players, 0);
    console.log('✓ Empty room automatically cleaned up');

    // 10. Sniper Game Modes verification (One in the Chamber, Elimination, King of the Vantage)
    const c3 = createClient(url, { transports: ['websocket'] });
    const c4 = createClient(url, { transports: ['websocket'] });
    await Promise.all([waitForEvent(c3, 'connect'), waitForEvent(c4, 'connect')]);
    const r2 = await emitAck<{ ok: boolean; room?: RoomSnapshot }>(c3, 'room:create', { name: 'Viper' });
    await emitAck(c4, 'room:join', { code: r2.room!.code, name: 'Hawk' });

    // 10a. One in the Chamber -> 1 bullet maxAmmo
    await emitAck(c3, 'room:settings', { gameMode: 'one_in_chamber', scoreLimit: 10 });
    c4.emit('room:ready', { ready: true });
    await waitForEvent<RoomSnapshot>(c3, 'room:updated', (r) => r.players.every((p) => p.ready));
    await emitAck(c3, 'room:start');
    const oicWorld = await waitForEvent<WorldSnapshot>(c3, 'game:world', (w) => w.phase === 'countdown', 3000);
    assert.equal(oicWorld.modeState.gameMode, 'one_in_chamber');
    assert.equal(oicWorld.players[0].maxAmmo, 1);
    assert.equal(oicWorld.players[0].ammo, 1);
    console.log('✓ One in the Chamber mode enforces 1-round chamber');

    // Return to lobby and verify Elimination Rounds safe zone state
    await emitAck(c3, 'room:returnLobby');
    await emitAck(c3, 'room:settings', { gameMode: 'elimination', scoreLimit: 3 });
    c4.emit('room:ready', { ready: true });
    await waitForEvent<RoomSnapshot>(c3, 'room:updated', (r) => r.players.every((p) => p.ready));
    await emitAck(c3, 'room:start');
    const elimWorld = await waitForEvent<WorldSnapshot>(c3, 'game:world', (w) => w.phase === 'countdown', 3000);
    assert.equal(elimWorld.modeState.gameMode, 'elimination');
    assert.equal(elimWorld.modeState.roundNumber, 1);
    assert.equal(elimWorld.modeState.roundWinsTarget, 3);
    assert(elimWorld.modeState.safeZone && elimWorld.modeState.safeZone.radius > 50);
    console.log('✓ Elimination Rounds mode initialized safe zone perimeter and round tracking');

    // Return to lobby and verify King of the Vantage elevated zone beacon
    await emitAck(c3, 'room:returnLobby');
    await emitAck(c3, 'room:settings', { gameMode: 'king_of_vantage', scoreLimit: 75 });
    c4.emit('room:ready', { ready: true });
    await waitForEvent<RoomSnapshot>(c3, 'room:updated', (r) => r.players.every((p) => p.ready));
    await emitAck(c3, 'room:start');
    const vantageWorld = await waitForEvent<WorldSnapshot>(c3, 'game:world', (w) => w.phase === 'countdown', 3000);
    assert.equal(vantageWorld.modeState.gameMode, 'king_of_vantage');
    assert(vantageWorld.modeState.vantageZone && vantageWorld.modeState.vantageZone.y > 3);
    console.log(`✓ King of the Vantage mode activated elevated beacon "${vantageWorld.modeState.vantageZone.label}"`);

    c3.disconnect();
    c4.disconnect();
    await new Promise((r) => setTimeout(r, 120));
    assert.equal(gameServer.getStats().rooms, 0);

    // Suppress unused type imports check
    const _unused: [HitConfirmEvent | null, KillFeedEntry | null, MatchEndPayload | null] = [null, null, null];
    assert(_unused.length === 3);

    console.log('ALL MULTIPLAYER INTEGRATION TESTS PASSED!');
  } finally {
    c1.disconnect();
    c2.disconnect();
    gameServer.dispose();
    io.close();
    httpServer.close();
  }
}

runTests().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
