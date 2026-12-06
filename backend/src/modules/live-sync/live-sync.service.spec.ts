import type { Socket } from "socket.io";
import { LiveSyncService } from "./live-sync.service";

function mockSocket(): Socket {
  const listeners = new Map<string, Array<() => void>>();
  return {
    disconnect: jest.fn(),
    connected: true,
    on: jest.fn((event: string, handler: () => void) => {
      const existing = listeners.get(event) ?? [];
      existing.push(handler);
      listeners.set(event, existing);
    }),
    off: jest.fn(),
  } as unknown as Socket;
}

describe("LiveSyncService", () => {
  let service: LiveSyncService;

  beforeEach(() => {
    service = new LiveSyncService();
  });

  it("déconnecte toutes les connexions suivies pour un utilisateur", () => {
    const a = mockSocket();
    const b = mockSocket();
    service.trackConnection("user-1", a);
    service.trackConnection("user-1", b);
    service.trackConnection("user-2", mockSocket());

    service.disconnectUserSessions("user-1");

    expect(a.disconnect).toHaveBeenCalledWith(true);
    expect(b.disconnect).toHaveBeenCalledWith(true);
    service.disconnectUserSessions("user-1");
    expect(a.disconnect).toHaveBeenCalledTimes(1);
  });

  it("désenregistre un socket à la déconnexion", () => {
    const socket = mockSocket();
    service.trackConnection("user-1", socket);
    service.untrackConnection("user-1", socket);
    service.disconnectUserSessions("user-1");
    expect(socket.disconnect).not.toHaveBeenCalled();
  });
});