/** The host: the device with the board open, which everyone else joins. */

import type Peer from 'peerjs';
import type { DataConnection } from 'peerjs';
import { newId } from '@/engine/types';
import { appAddress, codeOf, keyOf, loadPeer, meetingIdOf, newSecret, problem, qrTextOf } from '@/features/handoff';
import { loadNote } from '@/lib/storage/db';
import { type Change } from '@/engine/sync';
import type { Invite, Keep, Msg, Person, Presence, Rights } from './types';
import { IDLE, myName, releaseCurrent, setLive, useLive } from './store';
import { assetMsg, HELLO, Line } from './line';
import { Board } from './board';

/** Colours people are shown in, the host first. */
export const COLORS = ['#2f7de1', '#e5487a', '#1fa36b', '#e8890c', '#8b5cf6', '#0ea5b7', '#d9465f', '#6b8e23'];
/** The host says it is still there this often... */
export const PING_MS = 4000;

interface InviteRec {
  info: Invite;
  key: CryptoKey;
  peer: Peer;
}

interface GuestRec {
  person: Person;
  line: Line;
  invite: InviteRec;
}

export class Host extends Board {
  private invites: InviteRec[] = [];
  private guests = new Map<Line, GuestRec>();
  private me: Person = { id: 'host', name: myName(), color: COLORS[0], rights: 'edit', host: true };
  private ended = false;

  private people(): Person[] {
    return [this.me, ...[...this.guests.values()].map((g) => g.person)];
  }

  protected myId(): string {
    return this.me.id;
  }

  protected canDraw(): boolean {
    return true;
  }

  protected sendPresence(m: Presence): void {
    this.broadcast(m);
  }

  /** Tell the screens who is here and which invites exist. */
  publish(): void {
    setLive({ people: this.people(), invites: this.invites.map((r) => ({ ...r.info })) });
  }

  private broadcast(m: Msg, except?: Line): void {
    for (const line of this.guests.keys()) if (line !== except) line.send(m);
  }

  /** A new invite with these rights; earlier invites keep working. */
  async invite(rights: Rights, keep: Keep): Promise<void> {
    const secret = newSecret();
    const [id, key, PeerClass] = await Promise.all([meetingIdOf(secret), keyOf(secret), loadPeer()]);
    if (this.ended) return;
    const info: Invite = {
      id: newId(),
      code: codeOf(secret),
      qrText: qrTextOf(secret, appAddress(), 'join'),
      rights,
      keep,
      ready: false,
    };
    const peer = new PeerClass(id, { debug: 0 });
    const rec: InviteRec = { info, key, peer };
    this.invites.push(rec);
    peer.on('open', () => {
      info.ready = true;
      this.publish();
    });
    peer.on('error', (e) => {
      // A guest who could not be reached is no reason to close the invite.
      if ((e as { type?: string }).type === 'peer-unavailable') return;
      info.error = problem(e);
      this.publish();
    });
    peer.on('connection', (conn) => this.accept(conn, rec));
    this.publish();
  }

  private accept(conn: DataConnection, invite: InviteRec): void {
    const line = new Line(
      conn,
      invite.key,
      (m) => void this.fromGuest(line, invite, m),
      (plain) => {
        // A device that came to hand off notes: it hears this is a live board, and switches.
        if (plain.t === 'hello' && plain.mode !== 'live') line.close();
      },
      () => this.drop(line),
    );
    conn.on('open', () => conn.send(HELLO));
  }

  private async fromGuest(line: Line, invite: InviteRec, m: Msg): Promise<void> {
    if (this.ended) return;
    const guest = this.guests.get(line);
    if (m.t === 'join') {
      if (guest || !this.engine) return;
      const person: Person = {
        id: newId(),
        name: m.name.slice(0, 40) || 'Guest',
        color: COLORS[(this.guests.size + 1) % COLORS.length],
        rights: invite.info.rights,
      };
      this.guests.set(line, { person, line, invite });
      const note = await loadNote(this.noteId);
      const snap = this.engine.snapshot();
      if (!note) return;
      line.send({
        t: 'welcome',
        you: person.id,
        rights: invite.info.rights,
        keep: invite.info.keep,
        meta: { ...note.meta, paper: snap.paper, pinned: false, folderId: null },
        elements: snap.elements.slice(),
        people: this.people(),
      });
      // The pictures the board uses, after the board itself.
      const ids = new Set<string>();
      for (const el of snap.elements) if (el.type === 'image') ids.add(el.assetId);
      for (const id of ids) {
        const a = await assetMsg(id);
        if (a) line.send(a);
      }
      this.broadcast({ t: 'people', people: this.people() });
      this.publish();
      return;
    }
    if (!guest) return;
    if (m.t === 'change') {
      // A guest who may only look cannot change the board, whatever their device sends.
      if (guest.person.rights !== 'edit') return;
      this.applyRemote(m.c);
      this.broadcast({ t: 'change', from: guest.person.id, c: m.c });
      const need = await this.missing(m.c);
      if (need.length) line.send({ t: 'need', ids: need });
    } else if (m.t === 'need') {
      for (const id of m.ids) {
        const a = await assetMsg(id);
        if (a) line.send(a);
      }
    } else if (m.t === 'asset') {
      // A guest's picture: kept here, and passed to everyone else.
      if (await this.storeAsset(m)) this.broadcast(m, line);
    } else if (m.t === 'leave') {
      this.drop(line);
    } else if (m.t === 'ink' || m.t === 'cursor') {
      // Only those who may edit show ink; the sender is who sent it, whatever it says.
      if (m.t === 'ink' && guest.person.rights !== 'edit') return;
      const msg = { ...m, from: guest.person.id };
      this.presence(msg);
      this.broadcast(msg, line);
    }
  }

  private drop(line: Line): void {
    if (!this.guests.delete(line)) return;
    line.close();
    if (this.ended) return;
    this.broadcast({ t: 'people', people: this.people() });
    this.publish();
    this.showOthers();
  }

  /** Take one person off the board. */
  remove(personId: string): void {
    for (const [line, g] of this.guests) {
      if (g.person.id !== personId) continue;
      line.send({ t: 'removed' });
      this.drop(line);
    }
  }

  protected local(c: Change): void {
    this.broadcast({ t: 'change', from: this.me.id, c });
  }

  protected detached(): void {
    this.end();
  }

  private pinger: ReturnType<typeof setInterval> | undefined;
  /** Closing the app or the tab ends the board, rather than leaving everyone waiting. */
  private onPageHide = () => this.end();

  /** Start saying "still here", and end the board if this page goes away. */
  begin(): void {
    this.pinger = setInterval(() => this.broadcast({ t: 'ping' }), PING_MS);
    window.addEventListener('pagehide', this.onPageHide);
  }

  /** End the board for everyone: each person is told, then let go. */
  end(): void {
    if (this.ended) return;
    this.ended = true;
    clearInterval(this.pinger);
    window.removeEventListener('pagehide', this.onPageHide);
    this.unfollow();
    this.broadcast({ t: 'end' });
    const lines = [...this.guests.keys()];
    for (const line of lines) line.close();
    this.guests.clear();
    const peers = this.invites.map((r) => r.peer);
    // The connections close once "end" has left; the introductions after that.
    void Promise.all(lines.map((l) => l.drain())).then(() => setTimeout(() => peers.forEach((p) => p.destroy()), 1000));
    void this.agree();
    releaseCurrent(this);
    useLive.setState(IDLE);
  }
}
