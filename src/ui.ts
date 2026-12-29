import { save, prefs } from './save'
import { cars } from './data'
import { icon } from './icons'

export const ui = document.querySelector<HTMLElement>('#ui')!
export const btn = (id: string, label: string, i = '', cls = '') =>
  `<button class="${cls}" data-action="${id}" aria-label="${label}">${i ? icon(i) : ''}${cls.includes('square') ? '' : label}${cls.includes('primary') ? icon('go') : ''}</button>`
export const square = (id: string, i = id, label = id) => btn(id, label, i, 'square')
export const key = (s: string) =>
  `<kbd>${s.replace('Key', '').replace('Escape', 'Esc').replace('Space', '空格')}</kbd>`
export const head = (label: string, tag: string) =>
  `<header>${square('back', 'back', '返回')}<h2>${label}</h2><em>${tag}</em></header>`
export function slider(label: string, id: string, value: number, min: number, max: number, unit = '') {
  return `<label>${label}<input type="range" data-id="${id}" value="${value}" min="${min}" max="${max}"><output>${value}${unit}</output></label>`
}
export function switcher() {
  const c = cars[save.car]
  return `<div class="switcher">${square('prev', 'left', '上一辆')}<div><b>${c.name}</b><small>${c.kind}　·　${c.drive}　·　${c.hp} PS</small></div>${square('next', 'right', '下一辆')}</div>`
}
export function home() {
  ui.innerHTML = `<div class="home">
 <div class="top"><div class="profile"><div class="badge">${icon('wheel')}</div><div><b>车手等级 <i>LV. ${String(1 + Math.floor(save.xp / 500)).padStart(2, '0')}</i></b><div class="line"><div style="width:${(save.xp % 500) / 5}%"></div></div></div><span>${save.xp} XP</span></div>
 <div class="row">${square('sound', prefs.mute ? 'mute' : 'sound', '声音')}${square('expand', 'expand', '全屏')}${square('settings', 'gear', '设置')}</div></div>
 <div class="nav"><div class="brand"><img src="./mark.svg" alt=""><h1>驭境巡航</h1></div><div class="en">CRUISE HORIZON</div>
 <nav>${btn('brief', '开始比赛', 'flag', 'primary')}${btn('league', '五境冠军联赛', 'trophy')}${btn('garage', '我的车库', 'garage')}${btn('academy', '驾驶学院', 'school')}${btn('board', '本地排行', 'rank')}${btn('achievements', '成就图鉴', 'rank')}</nav></div>
 <div class="place">${icon('pin')} 潮汐海岸 <span></span> ${icon('sun')} 黄昏</div>
 <footer><div class="hints">${key('↑') + key('↓')} 选择　${key('Enter')} 确认　${key('←') + key('→')} 切换车辆</div>${switcher()}</footer></div>`
}
export function modal(title: string, body: string) {
  ui.innerHTML = `<div class="modal"><section class="panel"><h2>${title}</h2>${body}</section></div>`
}
