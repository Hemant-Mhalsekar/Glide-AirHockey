// A direct phone -> laptop link for controller input (WebRTC data channel).
//
// Normally input goes phone -> game server -> laptop. On the live site that server
// is far away, which adds delay and uneven timing. The two devices are usually on
// the same Wi-Fi, so they open a direct channel instead and use the server only to
// find each other. The channel never resends old positions (a late position is
// useless; only the newest matters), so one lost packet can't hold up the rest.
// If a direct link can't be made, everything keeps working through the server.

import { EVENTS } from '@glide/shared/events.js';

const RTC_CONFIG = {
  // A public STUN server helps the two devices discover each other's addresses.
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
};
const CHANNEL_OPTIONS = { ordered: false, maxRetransmits: 0 };

export function directLinkSupported() {
  if (typeof window === 'undefined' || typeof window.RTCPeerConnection !== 'function') return false;
  // ?relay in the address: always go through the server (for comparing the two routes).
  return !new URLSearchParams(window.location.search).has('relay');
}

/**
 * Phone side: offer a direct channel to the laptop.
 * onState('connecting' | 'direct' | 'server') reports which path input uses.
 * Returns { send(msg) -> true if sent directly, close() }.
 */
export function createPadLink(socket, onState) {
  if (!directLinkSupported()) {
    onState?.('server');
    return { send: () => false, close() {} };
  }
  let pc = null;
  let channel = null;
  let closed = false;

  function onSignal({ description, candidate }) {
    if (!pc) return;
    if (description) pc.setRemoteDescription(description).catch(() => {});
    if (candidate) pc.addIceCandidate(candidate).catch(() => {});
  }

  async function start() {
    stop();
    if (closed) return;
    onState?.('connecting');
    pc = new RTCPeerConnection(RTC_CONFIG);
    channel = pc.createDataChannel('input', CHANNEL_OPTIONS);
    channel.onopen = () => onState?.('direct');
    channel.onclose = () => onState?.('server');
    pc.onicecandidate = (e) => {
      if (e.candidate) socket.emit(EVENTS.PAD_SIGNAL, { candidate: e.candidate.toJSON() });
    };
    pc.onconnectionstatechange = () => {
      if (pc && ['failed', 'closed'].includes(pc.connectionState)) onState?.('server');
    };
    try {
      await pc.setLocalDescription(await pc.createOffer());
      socket.emit(EVENTS.PAD_SIGNAL, { description: pc.localDescription.toJSON() });
    } catch {
      onState?.('server');
    }
  }

  function stop() {
    channel?.close();
    pc?.close();
    channel = null;
    pc = null;
  }

  socket.on(EVENTS.PAD_SIGNAL, onSignal);

  return {
    /** Call after joining a seat (and again after a reconnect). */
    start,
    send(msg) {
      if (channel?.readyState !== 'open') return false;
      try {
        channel.send(JSON.stringify(msg));
        return true;
      } catch {
        return false;
      }
    },
    close() {
      closed = true;
      socket.off(EVENTS.PAD_SIGNAL, onSignal);
      stop();
    },
  };
}

/**
 * Laptop side: accept direct channels from phones.
 * onInput(seat, msg) gets each message; onState(seat, 'direct' | 'server').
 */
export function createHostLinks(socket, { onInput, onState }) {
  const peers = new Map(); // seat -> RTCPeerConnection

  function close(seat) {
    peers.get(seat)?.close();
    peers.delete(seat);
  }

  async function onSignal({ seat, description, candidate }) {
    if (!directLinkSupported() || !Number.isInteger(seat)) return;
    if (description?.type === 'offer') {
      close(seat); // a phone (re)connecting starts over
      const pc = new RTCPeerConnection(RTC_CONFIG);
      peers.set(seat, pc);
      pc.onicecandidate = (e) => {
        if (e.candidate) socket.emit(EVENTS.PAD_SIGNAL, { seat, candidate: e.candidate.toJSON() });
      };
      pc.ondatachannel = ({ channel }) => {
        channel.onopen = () => onState?.(seat, 'direct');
        channel.onclose = () => onState?.(seat, 'server');
        channel.onmessage = (e) => {
          try {
            onInput(seat, JSON.parse(e.data));
          } catch {
            // Ignore anything that isn't valid input.
          }
        };
      };
      try {
        await pc.setRemoteDescription(description);
        await pc.setLocalDescription(await pc.createAnswer());
        socket.emit(EVENTS.PAD_SIGNAL, { seat, description: pc.localDescription.toJSON() });
      } catch {
        close(seat);
      }
      return;
    }
    const pc = peers.get(seat);
    if (pc && candidate) pc.addIceCandidate(candidate).catch(() => {});
  }

  socket.on(EVENTS.PAD_SIGNAL, onSignal);

  return {
    close(seat) {
      if (seat === undefined) for (const s of [...peers.keys()]) close(s);
      else close(seat);
    },
  };
}
