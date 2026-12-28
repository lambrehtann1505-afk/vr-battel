// Отряд в зомби-режиме: каждый пишет только свой узел zombie/{отряд}/{uid}
export function joinSquad(F, dbRef, room, nick, fail){
  const uid = F.auth.currentUser.uid, path = 'zombie/' + room, mine = dbRef(path + '/' + uid);
  const net = {uid, others:{}, ready:false, host:false, sent:0, name:String(nick || 'Игрок').slice(0,16)};
  const subs = [
    F.onValue(dbRef('.info/connected'), v => { if (v.val()) F.onDisconnect(mine).remove(); }),
    F.onValue(dbRef(path), s => { net.others = s.val() ?? {}; delete net.others[uid]; net.ready = true; }, fail)
  ];
  net.send = data => F.set(mine, {n:net.name, ...data}).catch(() => {});
  net.leave = () => { subs.forEach(f => f()); F.remove(mine).catch(() => {}); };
  return net;
}
