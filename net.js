// Связь между игроками: знакомство через Firebase, игра и голос напрямую (WebRTC)
// Адрес вашего Worker (см. turn-worker.js). Пока пусто, работает только STUN.
const TURN_URL = '';
let F = null;
const dbRef = path => F.ref(F.db, path);
export async function initNet(firebase){
  F = firebase;
  if (!TURN_URL || !F.auth.currentUser) return;
  try {
    const token = await F.auth.currentUser.getIdToken();
    const r = await fetch(TURN_URL, {headers:{Authorization:'Bearer '+token}, signal:AbortSignal.timeout(6000)});
    if (r.ok) ICE.iceServers = [...STUN, ...await r.json()];
  } catch (e) { console.warn('TURN недоступен', e); }
}
const STUN = [{urls:'stun:stun.rtc.yandex.net:3478'}, {urls:'stun:stun.l.google.com:19302'}];
const ICE = {iceServers:STUN};
class Emitter {
  events = {};
  on(n, f){ (this.events[n] ??= []).push(f); }
  once(n, f){ this.on(n, f); }
  emit(n, v){ (this.events[n] ?? []).forEach(f => f(v)); }
}
class Link extends Emitter {
  open = false; ready = false; waiting = []; closed = false;
  constructor(owner, peer, cid, kind){
    super(); Object.assign(this, {owner, peer, cid, kind});
    const pc = this.peerConnection = new RTCPeerConnection(ICE);
    pc.onicecandidate = e => e.candidate && owner.post(peer, {type:'ice', cid, data:JSON.stringify(e.candidate)});
    pc.ontrack = e => this.emit('stream', e.streams[0]);
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed'){ if (kind === 'data' && !this.open) owner.emit('error', {type:'p2p'}); this.close(); }
    };
  }
  channel(dc){
    this.dc = dc;
    dc.onopen = () => { this.open = true; this.emit('open'); };
    dc.onmessage = e => this.emit('data', JSON.parse(e.data));
    dc.onclose = () => this.close();
  }
  send(m){ if (this.dc?.readyState === 'open') this.dc.send(JSON.stringify(m)); }
  async describe(type){
    const pc = this.peerConnection;
    await pc.setLocalDescription(await (type === 'offer' ? pc.createOffer() : pc.createAnswer()));
    await this.owner.post(this.peer, {type, cid:this.cid, kind:this.kind, data:JSON.stringify(pc.localDescription)});
  }
  async remote(sdp){
    await this.peerConnection.setRemoteDescription(JSON.parse(sdp));
    this.ready = true;
    for (const c of this.waiting.splice(0)) await this.peerConnection.addIceCandidate(c);
  }
  async answer(stream){
    await this.remote(this.offer);
    stream?.getTracks().forEach(t => this.peerConnection.addTrack(t, stream));
    await this.describe('answer');
  }
  close(){
    if (this.closed) return;
    this.closed = true; this.open = false; this.peerConnection.close(); this.emit('close');
  }
}
export class FirePeer extends Emitter {
  links = new Map(); connections = {}; destroyed = false; disconnected = false;
  constructor(id){ super(); this.id = id; this.start().catch(e => this.emit('error', {type: e?.type === 'auth' ? 'auth' : 'rules', detail: e?.code ?? e?.message ?? ''})); }
  async start(){
    const user = F.auth.currentUser;
    if (!user) throw {type:'auth'}; // не вошли в аккаунт: без него Firebase не пустит
    this.uid = user.uid;
    const owner = dbRef('rtc/owners/'+this.id), box = dbRef('rtc/box/'+this.id);
    await F.set(owner, this.uid);
    await F.onDisconnect(box).remove(); await F.onDisconnect(owner).remove();
    this.stop = F.onChildAdded(box, v => { const m = v.val(); F.remove(v.ref); this.receive(m).catch(e => console.warn(e)); });
    // после обрыва связи (свернули игру, сменилась сеть) Firebase удаляет лобби: записываем его заново
    this.watch = F.onValue(dbRef('.info/connected'), v => {
      if (!v.val() || this.destroyed) return;
      F.onDisconnect(box).remove().then(() => F.onDisconnect(owner).remove()).then(() => F.set(owner, this.uid)).catch(e => console.warn(e));
    });
    this.emit('open');
  }
  post(to, m){ return F.set(F.push(dbRef('rtc/box/'+to)), {...m, from:this.id}).catch(() => {}); }
  make(peer, cid, kind){
    const l = new Link(this, peer, cid, kind);
    this.links.set(cid, l); (this.connections[peer] ??= []).push(l);
    return l;
  }
  dial(peer, kind, setup){
    const l = this.make(peer, Math.random().toString(36).slice(2), kind);
    setup(l);
    F.get(dbRef('rtc/owners/'+peer)).then(v => v.exists() ? l.describe('offer') : this.emit('error', {type:'peer-unavailable'}))
      .catch(() => this.emit('error', {type:'rules'}));
    return l;
  }
  connect(peer){ return this.dial(peer, 'data', l => l.channel(l.peerConnection.createDataChannel('game'))); }
  call(peer, stream){ return this.dial(peer, 'media', l => stream.getTracks().forEach(t => l.peerConnection.addTrack(t, stream))); }
  async receive(m){
    let l = this.links.get(m.cid);
    if (m.type === 'offer'){
      l ??= this.make(m.from, m.cid, m.kind);
      l.offer = m.data;
      if (m.kind === 'media') return this.emit('call', l);
      l.peerConnection.ondatachannel = e => l.channel(e.channel);
      this.emit('connection', l);
      return l.answer();
    }
    if (m.type === 'ice'){
      l ??= this.make(m.from, m.cid, 'media');
      const c = JSON.parse(m.data);
      return l.ready ? l.peerConnection.addIceCandidate(c) : l.waiting.push(c);
    }
    if (l) return l.remote(m.data);
  }
  reconnect(){}
  destroy(){
    this.destroyed = true; this.stop?.(); this.watch?.(); this.links.forEach(l => l.close());
    F.remove(dbRef('rtc/box/'+this.id)).then(() => F.remove(dbRef('rtc/owners/'+this.id))).catch(() => {});
  }
}
