import {formatDate,yen,time} from './domain.js';
export const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const sourceLabel=e=>'Rhythm Speaker';
export function media(e,detail=false){return `<div class="event-media ${detail?'detail-media':''}">${e.flyer?`<img ${detail?'':'loading="lazy"'} src="${esc(e.flyer)}" alt="${esc(e.title)}の${e.flyerProvided?'提供':'公開'}フライヤー">${e.flyerProvided?'<small class="flyer-provenance">提供画像（Sites試作版のみ）</small>':''}`:`<div class="flyer-fallback"><span class="fallback-mark" aria-hidden="true">RS</span><span>${esc(e.instructor)}</span><strong>${formatDate(e.date)}</strong><small>フライヤー未登録</small></div>`}</div>`}
export function card(e,past){const prices=e.sessions.map(s=>s.price).filter(Number.isFinite),minimum=prices.length?Math.min(...prices):null;return `<article class="card">${media(e)}<div class="card-body"><div class="meta"><span>${sourceLabel(e)}</span><span>${past?'開催終了':e.sessions.length?'開催予定':'開催案内'}</span></div><p class="card-date">${formatDate(e.date)}</p><h4>${esc(e.title)}</h4><p class="teacher-name">講師：${esc(e.instructor)}</p><p class="description">${esc(e.summary||e.description||'詳細は準備中です。')}</p><div class="class-summary">${e.sessions.map(s=>`<div><span>${esc(s.name)}<small>${esc(s.start)}–${esc(s.end)} · ${esc(s.level||'レベル未登録')}</small></span><b>${yen(s.price)}</b></div>`).join('')||'<p>クラス情報は準備中です。</p>'}</div><div class="card-bottom"><span>${minimum===null?'料金未登録':yen(minimum)+(prices.length>1?'〜':'')}<small>${prices.length?' / 1名':''}</small></span><a class="detail-button" href="./event.html?slug=${encodeURIComponent(e.slug)}">${past?'開催記録を見る':'詳細・クラスを見る'} ↗</a></div></div></article>`}
export function calendar(month,items,selected,today,tabDate){const [y,m]=month.split('-').map(Number),offset=(new Date(Date.UTC(y,m-1,1)).getUTCDay()+6)%7,days=new Date(Date.UTC(y,m,0)).getUTCDate();return `${'<span class="blank" aria-hidden="true"></span>'.repeat(offset)}${Array.from({length:days},(_,i)=>{const n=i+1,date=`${month}-${String(n).padStart(2,'0')}`,count=items.filter(e=>e.date===date).length;return `<button class="day ${count?'event':''} ${date===selected?'selected':''} ${date===today?'today':''}" data-date="${date}" tabindex="${date===tabDate?0:-1}" aria-label="${formatDate(date)}、${count}件" aria-pressed="${date===selected}"><span>${n}</span>${count?`<small>${count}件</small>`:''}</button>`}).join('')}`}
export function classOptions(e,selected){return e.sessions.map((s,i)=>`<label class="class-option ${selected===s.id?'chosen':''}"><input type="radio" name="session" value="${esc(s.id)}" ${selected===s.id?'checked':''} required><span><small>CLASS ${i+1}</small><strong>${esc(s.name)}</strong><span>${esc(s.start)}–${esc(s.end)} · ${esc(s.level||'レベル未登録')}</span><b>${yen(s.price)} / 1名</b>${s.consumes?.length?'<span>複数クラスのセットです。席数は本番の既存処理で連動します。</span>':''}</span></label>`).join('')}

function workshopContactLink(message) {
 const officialLine = 'https://line.me/R/oaMessage/%40ypk3334t/?';
 return officialLine + encodeURIComponent(message);
}

function workshopOutreach() {
 const request = workshopContactLink('【ワークショップ開催リクエスト】\n受けたいテーマ：\n参加しやすい曜日・時間帯：');
 const host = workshopContactLink('【ワークショップ開催者応募】\nお名前・活動名：\n開催したい内容：\n希望時期：');
 return `<section aria-label="次のワークショップ">
  <p>受けたいテーマがある方や、ワークショップを開きたい方は、Rhythm Speaker公式LINEからご連絡ください。</p>
  <ul style="display:flex;flex-wrap:wrap;justify-content:center;gap:.5rem;list-style:none;padding:0">
   <li><a class="detail-button" style="display:inline-flex;align-items:center" href="${request}">LINEで開催をリクエスト</a></li>
   <li><a class="detail-button" style="display:inline-flex;align-items:center" href="${host}">LINEで開催者として応募</a></li>
  </ul>
 </section>`;
}

export function emptyResults(state,hasPeriodEvents,hasArchive){
 if(!hasPeriodEvents){
  const title=state.past?'開催記録はまだありません':'現在、開催予定のワークショップはありません';
  const action=!state.past&&hasArchive
   ?'<button class="primary" data-empty="archive">開催記録を見る</button>'
   :'';
  return `<div class="empty"><strong>${title}</strong>${state.past?'':workshopOutreach()}${action?`<p>${action}</p>`:''}</div>`;
 }
 const message=state.date
  ?'選んだ日には開催がありません。日付を解除するか、別の日をお選びください。'
  :state.query
   ?'講師名を変えるか、検索条件を解除してください。'
   :'この月には開催情報がありません。';
 const clear=state.date||state.query?'<button class="secondary" data-empty="clear">条件を解除</button> ':'';
 const list=state.view==='list'&&!state.date?'':`<button class="primary" data-empty="list">すべての${state.past?'開催記録':'開催予定'}を見る</button>`;
 return `<div class="empty"><strong>条件に合うワークショップはありません</strong><p>${message}</p>${clear}${list}</div>`;
}
