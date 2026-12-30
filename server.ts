import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';
import { INITIAL_CAMPAIGN_STATE } from './src/data/initialCampaign.ts';
import { syncCampaignCharacterNames } from './src/utils/dndRules.ts';
import type { CampaignState } from './src/types/vtt.ts';
import { registerBestiaryRoutes } from './server/bestiaryService.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface ClientSessionInfo {
  sessionId: string;
  userName: string;
  roomCode: string;
  activeDrag?: { roomCode: string; sceneId: string; tokenId: string };
}

// Per-room in-memory state (strictly isolated by roomCode so rooms never clobber each other)
const roomStates = new Map<string, CampaignState>();
roomStates.set(INITIAL_CAMPAIGN_STATE.codigoSala, structuredClone(INITIAL_CAMPAIGN_STATE));
const clientSessions = new Map<WebSocket, ClientSessionInfo>();

function getRoomState(roomCode: string): CampaignState | undefined {
  return roomStates.get((roomCode || INITIAL_CAMPAIGN_STATE.codigoSala).toUpperCase());
}

async function startServer() {
  const app = express();
  const server = http.createServer(app);

  // Support high-resolution image uploads in JSON payloads up to 50MB
  app.use(express.json({ limit: '50mb' }));

  // REST API fallback & state inspection
  app.get('/api/campaign', (req, res) => {
    const code = String(req.query.room || INITIAL_CAMPAIGN_STATE.codigoSala).toUpperCase();
    res.json(getRoomState(code) || INITIAL_CAMPAIGN_STATE);
  });

  app.post('/api/campaign/sync', (req, res) => {
    if (req.body && req.body.state) {
      const incoming = req.body.state as CampaignState;
      const roomCode = (incoming.codigoSala || INITIAL_CAMPAIGN_STATE.codigoSala).toUpperCase();
      incoming.nomesCampanha = syncCampaignCharacterNames(
        incoming.nomesCampanha || [],
        incoming.fichas || []
      );
      roomStates.set(roomCode, incoming);
      broadcastToRoom(roomCode, { type: 'campaign:state', roomCode, payload: incoming });
      res.json({ ok: true });
      return;
    }
    res.status(400).json({ error: 'Invalid state payload' });
  });

  // Bestiário 5e.tools (busca, detalhes e proxy seguro de tokens)
  registerBestiaryRoutes(app);

  // WebSocket Server on the same HTTP server (port 3000)
  const wss = new WebSocketServer({ server, path: '/ws' });

  function broadcastToRoom(roomCode: string, message: unknown, excludeClient?: WebSocket) {
    const targetRoom = (roomCode || INITIAL_CAMPAIGN_STATE.codigoSala).toUpperCase();
    const raw = JSON.stringify(message);
    for (const client of wss.clients) {
      if (client === excludeClient || client.readyState !== WebSocket.OPEN) continue;
      const info = clientSessions.get(client);
      if (!info || info.roomCode === targetRoom) {
        client.send(raw);
      }
    }
  }

  wss.on('connection', (ws) => {
    ws.on('message', (data) => {
      try {
        const msg = JSON.parse(data.toString());
        if (!msg || typeof msg.type !== 'string') return;

        switch (msg.type) {
          case 'session:register': {
            const { sessionId, userName, requestedRole, roomCode: rawRoom } = msg.payload || {};
            if (!sessionId) break;
            const roomCode = String(rawRoom || INITIAL_CAMPAIGN_STATE.codigoSala).toUpperCase();
            clientSessions.set(ws, {
              sessionId,
              userName: userName || 'Jogador',
              roomCode,
            });

            const existingRoom = roomStates.get(roomCode);
            if (existingRoom) {
              if (requestedRole !== 'jogador') {
                existingRoom.mestreSessionId = sessionId;
                existingRoom.mestreNome = userName || 'Mestre (GM)';
              }
              ws.send(
                JSON.stringify({
                  type: 'campaign:init',
                  roomCode,
                  payload: existingRoom,
                })
              );
            }
            break;
          }
          case 'gm:claim': {
            const { sessionId, userName, roomCode: rawRoom } = msg.payload || {};
            if (!sessionId) break;
            const info = clientSessions.get(ws);
            const roomCode = String(
              rawRoom || info?.roomCode || INITIAL_CAMPAIGN_STATE.codigoSala
            ).toUpperCase();
            const roomState = roomStates.get(roomCode);
            if (roomState) {
              roomState.mestreSessionId = sessionId;
              roomState.mestreNome = userName || 'Mestre (GM)';
            }
            broadcastToRoom(roomCode, {
              type: 'gm:lock_update',
              roomCode,
              payload: {
                mestreSessionId: sessionId,
                mestreNome: userName || 'Mestre (GM)',
              },
            });
            break;
          }
          case 'gm:release': {
            const { sessionId, roomCode: rawRoom } = msg.payload || {};
            const info = clientSessions.get(ws);
            const roomCode = String(
              rawRoom || info?.roomCode || INITIAL_CAMPAIGN_STATE.codigoSala
            ).toUpperCase();
            const roomState = roomStates.get(roomCode);
            if (roomState && roomState.mestreSessionId === sessionId) {
              roomState.mestreSessionId = null;
              roomState.mestreNome = null;
            }
            break;
          }
          case 'campaign:update': {
            if (msg.payload) {
              const incoming = msg.payload as CampaignState;
              const info = clientSessions.get(ws);
              const roomCode = String(
                msg.roomCode ||
                  incoming.codigoSala ||
                  info?.roomCode ||
                  INITIAL_CAMPAIGN_STATE.codigoSala
              ).toUpperCase();
              if (info) {
                info.roomCode = roomCode;
              }
              incoming.nomesCampanha = syncCampaignCharacterNames(
                incoming.nomesCampanha || [],
                incoming.fichas || []
              );
              roomStates.set(roomCode, incoming);
              broadcastToRoom(
                roomCode,
                { type: 'campaign:state', roomCode, payload: incoming },
                ws
              );
            }
            break;
          }
          case 'roll:push':
          case 'log:append': {
            const entry = msg.payload;
            const info = clientSessions.get(ws);
            const roomCode = String(
              msg.roomCode || info?.roomCode || INITIAL_CAMPAIGN_STATE.codigoSala
            ).toUpperCase();
            const roomState = roomStates.get(roomCode);
            if (entry && entry.id) {
              if (roomState) {
                const exists = roomState.logsCombate.some((l) => l.id === entry.id);
                if (!exists) {
                  roomState.logsCombate = [entry, ...roomState.logsCombate].slice(0, 200);
                }
              }
              broadcastToRoom(roomCode, { type: 'roll:pushed', roomCode, payload: entry }, ws);
            }
            break;
          }
          case 'token:live_drag': {
            const pkt = msg.payload;
            const info = clientSessions.get(ws);
            const roomCode = String(
              msg.roomCode || info?.roomCode || INITIAL_CAMPAIGN_STATE.codigoSala
            ).toUpperCase();
            if (pkt && pkt.tokenId && typeof pkt.x === 'number' && typeof pkt.y === 'number') {
              if (info) {
                info.roomCode = roomCode;
                info.activeDrag = {
                  roomCode,
                  sceneId: pkt.sceneId,
                  tokenId: pkt.tokenId,
                };
              }
              broadcastToRoom(roomCode, { type: 'token:live_drag', roomCode, payload: pkt }, ws);
            }
            break;
          }
          case 'token:live_clear': {
            const { sceneId, tokenId } = msg.payload || {};
            const info = clientSessions.get(ws);
            const roomCode = String(
              msg.roomCode || info?.roomCode || INITIAL_CAMPAIGN_STATE.codigoSala
            ).toUpperCase();
            if (tokenId) {
              if (info && info.activeDrag?.tokenId === tokenId) {
                info.activeDrag = undefined;
              }
              broadcastToRoom(
                roomCode,
                { type: 'token:live_clear', roomCode, payload: { sceneId, tokenId } },
                ws
              );
            }
            break;
          }
          case 'damage:target_line': {
            const line = msg.payload;
            const info = clientSessions.get(ws);
            const roomCode = String(
              msg.roomCode || info?.roomCode || INITIAL_CAMPAIGN_STATE.codigoSala
            ).toUpperCase();
            if (line && line.id && line.attackerTokenId && line.targetTokenId) {
              const roomState = roomStates.get(roomCode);
              if (roomState) {
                const prevLines = Array.isArray(roomState.linhasAlvoAtivas)
                  ? roomState.linhasAlvoAtivas
                  : [];
                roomState.linhasAlvoAtivas = [
                  ...prevLines.filter(
                    (l) => l.id !== line.id && l.ownerSessionId !== line.ownerSessionId
                  ),
                  line,
                ];
              }
              broadcastToRoom(
                roomCode,
                { type: 'damage:target_line', roomCode, payload: line },
                ws
              );
            }
            break;
          }
          case 'damage:target_clear': {
            const filter = msg.payload || {};
            const info = clientSessions.get(ws);
            const roomCode = String(
              msg.roomCode || info?.roomCode || INITIAL_CAMPAIGN_STATE.codigoSala
            ).toUpperCase();
            const roomState = roomStates.get(roomCode);
            if (roomState && Array.isArray(roomState.linhasAlvoAtivas)) {
              roomState.linhasAlvoAtivas = roomState.linhasAlvoAtivas.filter((l) => {
                if (filter.lineId && l.id === filter.lineId) return false;
                if (filter.ownerSessionId && l.ownerSessionId === filter.ownerSessionId) return false;
                if (
                  filter.tokenId &&
                  (l.attackerTokenId === filter.tokenId || l.targetTokenId === filter.tokenId)
                ) {
                  return false;
                }
                return true;
              });
            }
            broadcastToRoom(
              roomCode,
              { type: 'damage:target_clear', roomCode, payload: filter },
              ws
            );
            break;
          }
          case 'damage:blood_alert': {
            const alert = msg.payload;
            const info = clientSessions.get(ws);
            const roomCode = String(
              msg.roomCode || info?.roomCode || INITIAL_CAMPAIGN_STATE.codigoSala
            ).toUpperCase();
            if (alert && alert.targetTokenId && typeof alert.totalDamage === 'number') {
              broadcastToRoom(
                roomCode,
                { type: 'damage:blood_alert', roomCode, payload: alert },
                ws
              );
            }
            break;
          }
          case 'heal:target_line': {
            const line = msg.payload;
            const info = clientSessions.get(ws);
            const roomCode = String(
              msg.roomCode || info?.roomCode || INITIAL_CAMPAIGN_STATE.codigoSala
            ).toUpperCase();
            if (line && line.id && line.targetTokenId) {
              const roomState = roomStates.get(roomCode);
              if (roomState) {
                const prevLines = Array.isArray(roomState.linhasCuraAtivas)
                  ? roomState.linhasCuraAtivas
                  : [];
                roomState.linhasCuraAtivas = [
                  ...prevLines.filter(
                    (l) => l.id !== line.id && l.ownerSessionId !== line.ownerSessionId
                  ),
                  line,
                ];
              }
              broadcastToRoom(
                roomCode,
                { type: 'heal:target_line', roomCode, payload: line },
                ws
              );
            }
            break;
          }
          case 'heal:target_clear': {
            const filter = msg.payload || {};
            const info = clientSessions.get(ws);
            const roomCode = String(
              msg.roomCode || info?.roomCode || INITIAL_CAMPAIGN_STATE.codigoSala
            ).toUpperCase();
            const roomState = roomStates.get(roomCode);
            if (roomState && Array.isArray(roomState.linhasCuraAtivas)) {
              roomState.linhasCuraAtivas = roomState.linhasCuraAtivas.filter((l) => {
                if (filter.lineId && l.id === filter.lineId) return false;
                if (filter.ownerSessionId && l.ownerSessionId === filter.ownerSessionId) return false;
                if (
                  filter.tokenId &&
                  (l.healerTokenId === filter.tokenId || l.targetTokenId === filter.tokenId)
                ) {
                  return false;
                }
                return true;
              });
            }
            broadcastToRoom(
              roomCode,
              { type: 'heal:target_clear', roomCode, payload: filter },
              ws
            );
            break;
          }
          case 'heal:screen_alert': {
            const alert = msg.payload;
            const info = clientSessions.get(ws);
            const roomCode = String(
              msg.roomCode || info?.roomCode || INITIAL_CAMPAIGN_STATE.codigoSala
            ).toUpperCase();
            if (alert && alert.targetTokenId && typeof alert.rawHeal === 'number') {
              broadcastToRoom(
                roomCode,
                { type: 'heal:screen_alert', roomCode, payload: alert },
                ws
              );
            }
            break;
          }
          case 'token:move': {
            const { sceneId, tokenId, x, y, memoriaExplorada } = msg.payload || {};
            const info = clientSessions.get(ws);
            const roomCode = String(
              msg.roomCode || info?.roomCode || INITIAL_CAMPAIGN_STATE.codigoSala
            ).toUpperCase();
            const roomState = roomStates.get(roomCode);
            if (roomState) {
              const scene = roomState.cenas.find((c) => c.id === sceneId);
              if (scene) {
                const token = scene.tokens.find((t) => t.id === tokenId);
                if (token && typeof x === 'number' && typeof y === 'number') {
                  token.x = x;
                  token.y = y;
                  if (Array.isArray(memoriaExplorada)) {
                    token.memoriaExplorada = memoriaExplorada;
                  }
                }
              }
            }
            if (tokenId && typeof x === 'number' && typeof y === 'number') {
              broadcastToRoom(
                roomCode,
                {
                  type: 'token:moved',
                  roomCode,
                  payload: {
                    sceneId,
                    tokenId,
                    x,
                    y,
                    memoriaExplorada,
                  },
                },
                ws
              );
            }
            break;
          }
          default:
            break;
        }
      } catch (err) {
        console.error('WS message error:', err);
      }
    });

    ws.on('close', () => {
      const info = clientSessions.get(ws);
      clientSessions.delete(ws);
      if (info?.activeDrag) {
        broadcastToRoom(info.activeDrag.roomCode, {
          type: 'token:live_clear',
          roomCode: info.activeDrag.roomCode,
          payload: {
            sceneId: info.activeDrag.sceneId,
            tokenId: info.activeDrag.tokenId,
          },
        });
      }
      if (info) {
        const roomState = roomStates.get(info.roomCode);
        if (roomState && roomState.mestreSessionId === info.sessionId) {
          const stillConnected = Array.from(clientSessions.values()).some(
            (s) => s.sessionId === info.sessionId && s.roomCode === info.roomCode
          );
          if (!stillConnected) {
            roomState.mestreSessionId = null;
            roomState.mestreNome = null;
            broadcastToRoom(info.roomCode, {
              type: 'gm:lock_update',
              roomCode: info.roomCode,
              payload: { mestreSessionId: null, mestreNome: null },
            });
          }
        }
      }
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
        watch: process.env.DISABLE_HMR === 'true' ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use('/api', (_req, res) => {
      res.status(404).json({ error: 'Endpoint da API não encontrado.' });
    });
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Owlbear Quest VTT server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
