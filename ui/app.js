const errorText=error=>window.LanternErrors.userMessage(error);
const $=s=>document.querySelector(s),api=window.lantern;
const icon=name=>window.LanternIcons.svg(name);
function icons(root=document){root.querySelectorAll('[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon));}icons();
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const size=n=>{if(!n)return '0 B';const units=['B','KB','MB','GB','TB'];const i=Math.min(Math.floor(Math.log(n)/Math.log(1024)),4);return `${(n/1024**i).toLocaleString('zh-CN',{maximumFractionDigits:1})} ${units[i]}`;};
const date=n=>new Date(n).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false});
const basename=p=>p.replaceAll('\\','/').split('/').pop();
let state,view='devices',peerId='',attachments=[],locationKey='received',currentRoot='',fileData=[],selected=new Set(),page=1,ascending=true,lastIndex=0,listNonce=0,lastTimeline='',toastTimer;
const drafts=new Map(),filters={q:'',type:'',status:'',days:'',size:''};
function toast(text,tone='info'){const el=$('#toast');el.textContent=text;el.dataset.tone=tone;el.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.hidden=true,tone==='error'?8500:5500);}
async function attempt(fn){try{return await fn();}catch(e){toast(errorText(e),'error');return null;}}
let modalAction,modalBusy=false,refreshDevicesBusy=false;
function modal(title,html,submit,action){$('#modal-title').textContent=title;$('#modal-body').innerHTML=html;$('#modal-submit').textContent=submit;$('#modal-error').textContent='';modalAction=action;$('#modal-submit').disabled=false;$('#modal').showModal();$('#modal-cancel').focus();}
$('#modal-close').onclick=$('#modal-cancel').onclick=()=>{if(!modalBusy)$('#modal').close();};
$('#modal').addEventListener('cancel',e=>{if(modalBusy)e.preventDefault();});
$('#modal-form').onsubmit=async e=>{e.preventDefault();if(modalBusy)return;modalBusy=true;$('#modal-submit').disabled=true;try{await modalAction();}catch(e){$('#modal-error').textContent=errorText(e);}finally{modalBusy=false;$('#modal-submit').disabled=false;}};
function confirmAction(title,text,label,fn){modal(title,`<p>${esc(text)}</p>`,label,async()=>{await fn();$('#modal').close();});}
function empty(title,description,button=''){return `<div class="empty"><div class="empty-icon">${icon('file')}</div><h2>${esc(title)}</h2><p>${esc(description)}</p>${button}</div>`;}
function navigate(next){const previous=view;view=next;document.body.classList.toggle('home-mode',view==='devices');document.body.classList.toggle('chat-mode',view==='chat');$('#back-chat').hidden=!peerId||view==='chat';const panel=$('#'+view);panel.classList.remove('page-enter');void panel.offsetWidth;panel.classList.add('page-enter');document.querySelectorAll('.view').forEach(el=>el.hidden=el.id!==view);document.querySelectorAll('[data-view]').forEach(el=>{el.classList.toggle('active',el.dataset.view===view);if(el.dataset.view===view)el.setAttribute('aria-current','page');else el.removeAttribute('aria-current');});$('#page-title').textContent={devices:'设备',chat:'聊天',files:'文件管理',settings:'设置'}[view];document.title='Lantern';
  if(view==='files')loadFiles();if(view==='settings'){settingsView();requestAnimationFrame(updateSettingsAnchor);}if(view==='devices'&&previous!=='devices')satellite.enter();}
document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>navigate(b.dataset.view));
function showLocalDevice(){if(!state)return;
  modal(state.name,`<p>本机连接地址</p><code class="local-address">${esc(state.addresses.map(address=>address+':'+state.port).join(' / ')||'未找到局域网地址')}</code><p>配对码</p><div id="local-pair-code" class="local-code">${esc(state.code)}</div><p>在另一台电脑上输入此配对码。</p><details><summary>设备指纹</summary><code>${esc(state.fingerprint)}</code></details><div class="local-actions"><button id="local-connect" type="button" class="button">手动连接</button><button id="local-files" type="button" class="button">文件管理</button><button id="local-settings" type="button" class="button">设置</button></div>`,'关闭',async()=>$('#modal').close());
  $('#local-connect').onclick=()=>{$('#modal').close();connectDialog();};$('#local-files').onclick=()=>{$('#modal').close();navigate('files');};$('#local-settings').onclick=()=>{$('#modal').close();navigate('settings');};
}
const satellite=new window.LanternSatellite($('#satellite-map'),{onPaired:peer=>selectPeer(peer.id),onUnpaired:peer=>connectDialog(peer),onSelf:()=>showLocalDevice()});
$('#chat-back').onclick=()=>navigate('devices');$('#back-chat').onclick=()=>selectPeer(peerId);$('#local-info-btn').onclick=()=>showLocalDevice();
async function triggerRefreshDevices(silentToast=false){
  if(refreshDevicesBusy)return;
  refreshDevicesBusy=true;
  const button=$('#refresh-devices');
  button.disabled=true;button.classList.add('refreshing');button.setAttribute('aria-busy','true');
  try{
    state=await api.refreshDevices();
    render();
    if(!silentToast)toast('已重新搜索设备并同步连接状态');
  }catch(error){
    toast(errorText(error),'error');
  }finally{
    refreshDevicesBusy=false;button.disabled=false;button.classList.remove('refreshing');button.removeAttribute('aria-busy');
  }
}
const pauseBackground=()=>document.body.classList.toggle('window-inactive',document.hidden||!document.hasFocus());
window.addEventListener('blur',pauseBackground);window.addEventListener('focus',pauseBackground);document.addEventListener('visibilitychange',pauseBackground);

function selectPeer(id){drafts.set(peerId,{text:$('#message').value,attachments});peerId=id;const draft=drafts.get(id);$('#message').value=draft?.text||'';attachments=draft?.attachments||[];renderAttachments();lastTimeline='';navigate('chat');render();resizeComposer();}
function render(){if(!state)return;$('#manual-connect').disabled=false;$('#local-info-btn').disabled=false;if(!refreshDevicesBusy)$('#refresh-devices').disabled=false;if($('#manual-local-code'))$('#manual-local-code').textContent=state.code;satellite.update(state);if($('#local-pair-code'))$('#local-pair-code').textContent=state.code;$('#screenshot-hint').textContent='截图 · '+state.settings.shortcut.split('+').join(' + ');
  const footerAddr=$('#footer-address');if(footerAddr)footerAddr.textContent=state.addresses?.length?`· ${state.addresses[0]}:${state.port}`:'';

  const peer=state.peers.find(p=>p.id===peerId);
  $('#chat-name').textContent=peer?.name||'选择一台设备';
  const dot=$('#chat-dot');
  if(dot){dot.className='status-dot'+(peer?(peer.online?' is-online':peer.oneWay?' is-warning':' is-offline'):'');}
  const peerAddr=peer?.host&&peer?.port?`${peer.host}:${peer.port}`:'';
  $('#chat-status').textContent=peer
    ?(peer.online?`在线 · 加密连接${peerAddr?' · '+peerAddr:''}`:peer.oneWay?`连接异常（对方可连本机，但本机无法连向对方）${peerAddr?' · '+peerAddr:''}`:`离线${peerAddr?' · 上次地址 '+peerAddr:''}`)
    :'配对后，即可开始聊天和传文件';
  const banner=$('#chat-banner');
  if(banner){
    if(peer&&(!peer.online||peer.oneWay)){
      const reason=peer.lastError||(peer.oneWay
        ?`检测到单向连通（目标 ${peerAddr}）：对方能连到本机，但本机无法连接对方。通常是对方 Windows 防火墙拦截了入站连接，或对方重启后端口已变更。`
        :`对方当前离线或暂不可达${peerAddr?'（目标 '+peerAddr+'）':''}，请确认对方已打开 Lantern 且在同一局域网。`);
      const bannerTitle=peer.oneWay?'单向连接异常：暂时无法发消息和文件':'对方暂不可达：暂时无法发送';
      const bannerHtml=`<div class="chat-banner-main"><strong>${esc(bannerTitle)}</strong><p>${esc(reason)}</p></div><button type="button" class="button chat-banner-refresh" id="banner-refresh">刷新连接</button>`;
      if(banner.dataset.key!==reason){banner.dataset.key=reason;banner.innerHTML=bannerHtml;$('#banner-refresh').onclick=()=>triggerRefreshDevices();}
      banner.classList.toggle('is-warning',!!peer.oneWay);
      banner.hidden=false;
    }else{
      banner.hidden=true;banner.dataset.key='';
    }
  }
  $('#send').disabled=!peer||!peer.online;$('#attach-file').disabled=$('#attach-folder').disabled=!peer;
  const events=[...state.messages.filter(m=>m.peerId===peerId).map(m=>({...m,kind:'message'})),...state.transfers.filter(t=>t.peerId===peerId).map(t=>({...t,kind:'transfer'}))].sort((a,b)=>a.time-b.time);
  const key=JSON.stringify([peerId,events]);if(lastTimeline!==key){lastTimeline=key;const nearBottom=$('#timeline').scrollHeight-$('#timeline').scrollTop-$('#timeline').clientHeight<100;
    const preservedImages=new Map([...$('#timeline').querySelectorAll('[data-image-transfer]')].map(host=>[host.dataset.imageTransfer,host]));
    $('#timeline').innerHTML=!peer?empty('选择设备开始传输','两台设备需连接同一网络。','<button class="button primary" id="empty-connect">连接设备</button>'):!events.length?empty('暂无消息','输入文字，或选择文件发送。'):events.map(event=>event.kind==='message'?textMessageCard(event):transferCard(event)).join('');
    $('#timeline').querySelectorAll('[data-image-transfer]').forEach(host=>{const previous=preservedImages.get(host.dataset.imageTransfer);if(previous)host.replaceWith(previous);});
    $('#empty-connect')?.addEventListener('click',()=>connectDialog());
    $('#timeline').querySelectorAll('[data-copy-message]').forEach(button=>button.onclick=()=>attempt(async()=>{await api.copyMessage(button.dataset.copyMessage);toast('消息已复制');}));
    $('#timeline').querySelectorAll('[data-message-retry]').forEach(b=>b.onclick=()=>attempt(async()=>{const res=await api.retryMessage(b.dataset.messageRetry);await refresh();if(res?.status==='失败')toast(res.error||'重发失败','error');}));
    $('#timeline').querySelectorAll('[data-refresh-conn]').forEach(b=>b.onclick=()=>triggerRefreshDevices());
    bindTransferActions($('#timeline'));if(nearBottom)$('#timeline').scrollTop=$('#timeline').scrollHeight;
  }
  const active=state.transfers.filter(t=>['传输中','准备中','校验中','等待接收'].includes(t.status));$('#transfer-summary').textContent=active.length?`${active.length} 项传输 · ${size(active.reduce((n,t)=>n+(t.speed||0),0))}/s`:'没有进行中的传输';
  if(view==='settings')updateConnectionDetails();
  if(view==='files'&&!currentRoot){fileData=historyFiles();renderTable();}
}
function imageCandidate(t){return /\.(png|jpe?g|gif|webp|bmp)$/i.test(t.name);}
function imageTransfer(t){return t.status==='已完成'&&t.path&&imageCandidate(t);}
function imageUrl(id){return `lantern-image://transfer/${encodeURIComponent(id)}`;}
function failureBanner(reason,retryAttr,retryId){
  const text=reason?errorText(reason):'发送失败，未知原因。请刷新连接后重试。';
  return `<div class="error-banner" role="alert"><div class="error-banner-text"><strong>发送失败</strong><span>${esc(text)}</span></div><div class="error-banner-actions">${retryAttr&&retryId?`<button type="button" class="link" ${retryAttr}="${esc(retryId)}">重试</button>`:''}<button type="button" class="link" data-refresh-conn="1">刷新连接</button></div></div>`;
}
function textMessageCard(event){
  const failed=event.direction==='out'&&event.status==='失败';
  const banner=failed?failureBanner(event.error,'data-message-retry',event.id):'';
  return `<div class="message ${event.direction}${failed?' is-failed':''}">
    <div class="bubble">${esc(event.text)}</div>
    ${banner}
    <div class="msg-meta">${date(event.time)} · <span class="msg-status">${esc(event.status)}</span><button class="message-copy" data-copy-message="${esc(event.id)}" aria-label="复制消息" title="复制消息">${icon('copy')}</button></div>
  </div>`;
}
function transferCard(t){
  const failed=['失败','已中断'].includes(t.status);
  const canRetry=['失败','已中断','已取消'].includes(t.status)&&t.direction==='out';
  if(imageCandidate(t))return `<div class="message ${t.direction}${failed?' is-failed':''}"><div class="image-message"><div class="image-frame-host" data-image-transfer="${t.id}"></div><div class="image-caption"><span>${esc(basename(t.name))}</span>${t.path&&t.status==='已完成'?`<button class="link" data-open-transfer="${t.id}">定位</button>`:''}</div><div class="image-transfer-actions">${t.status==='等待接收'&&t.direction==='in'?`<button class="link" data-accept="${t.id}">接收</button><button class="link" data-cancel="${t.id}">拒绝</button>`:''}${['传输中','准备中','校验中','等待接收'].includes(t.status)?`<button class="link" data-cancel="${t.id}">取消</button>`:''}</div>${failed||t.error?failureBanner(t.error,canRetry?'data-retry':'',t.id):''}</div><div class="msg-meta">${date(t.time)} · ${esc(t.status)}${t.status==='传输中'&&t.size?` · ${Math.round(t.offset/t.size*100)}%`:''}</div></div>`;
  const percent=t.size?Math.round(t.offset/t.size*100):t.status==='已完成'?100:0;return `<div class="message ${t.direction}${failed?' is-failed':''}"><div class="transfer-card"><div class="transfer-top"><span class="file-symbol">${icon(/\.(zip|rar|7z|tar|gz)$/i.test(t.name)?'archive':'file')}</span><div><strong>${esc(t.name)}</strong><small>${size(t.size)} · ${t.direction==='in'?'接收':'发送'}</small></div></div><progress value="${percent}" max="100" aria-label="${esc(t.name)} 传输进度 ${percent}%"></progress><div class="transfer-actions"><span>${esc(t.status)}${t.status==='传输中'?` · ${percent}% · ${size(t.speed||0)}/s`:''}</span><span>${t.status==='等待接收'&&t.direction==='in'?`<button class="link" data-accept="${t.id}">接收</button><button class="link" data-cancel="${t.id}">拒绝</button>`:''}${canRetry&&!failed?`<button class="link" data-retry="${t.id}">重试</button>`:''}${['传输中','准备中','校验中','等待接收'].includes(t.status)?`<button class="link" data-cancel="${t.id}">取消</button>`:''}${t.status==='已完成'&&t.path?`<button class="link" data-open-transfer="${t.id}">显示文件</button>`:''}</span></div>${failed||t.error?failureBanner(t.error,canRetry?'data-retry':'',t.id):''}</div><div class="msg-meta">${date(t.time)}</div></div>`;}
function bindTransferActions(root){
  root.querySelectorAll('[data-image-transfer]').forEach(host=>{const transfer=state.transfers.find(t=>t.id===host.dataset.imageTransfer);if(transfer)window.LanternControls.image(host,{transfer,onPreview:id=>openImageViewer(id),onRetry:id=>attempt(()=>api.retry(id))});});
for(const [attribute,fn] of [['retry',id=>api.retry(id)],['cancel',id=>api.cancel(id)],['accept',id=>api.accept(id,true)],['open-transfer',id=>api.fileAction('reveal',[state.transfers.find(t=>t.id===id).path])]])root.querySelectorAll(`[data-${attribute}]`).forEach(b=>b.onclick=()=>attempt(fn.bind(null,b.getAttribute('data-'+attribute))));}
const viewer=$('#image-viewer'),viewerImage=$('#viewer-image');let viewerItems=[],viewerIndex=0,viewerZoom=1;
function sizeViewerImage(){if(!viewer.open||!viewerImage.naturalWidth)return;const stage=$('#image-stage'),fit=Math.min(1,Math.max(1,stage.clientWidth-120)/viewerImage.naturalWidth,Math.max(1,stage.clientHeight-140)/viewerImage.naturalHeight);viewerImage.style.width=Math.max(1,Math.round(viewerImage.naturalWidth*fit*viewerZoom))+'px';viewerImage.style.height=Math.max(1,Math.round(viewerImage.naturalHeight*fit*viewerZoom))+'px';$('#viewer-scale').textContent=Math.round(viewerZoom*100)+'%';$('#viewer-zoom-out').disabled=viewerZoom<=.25;$('#viewer-zoom-in').disabled=viewerZoom>=4;}
function showViewerImage(){const item=viewerItems[viewerIndex];if(!item)return;viewerZoom=1;viewerImage.hidden=false;$('#viewer-error').hidden=true;viewerImage.removeAttribute('style');viewerImage.alt=item.name;viewerImage.src=imageUrl(item.id);$('#viewer-prev').disabled=viewerIndex===0;$('#viewer-next').disabled=viewerIndex===viewerItems.length-1;$('#viewer-count').textContent=(viewerIndex+1)+' / '+viewerItems.length;$('#viewer-scale').textContent='100%';$('#viewer-zoom-out').disabled=false;$('#viewer-zoom-in').disabled=false;$('#image-stage').scrollTo(0,0);if(viewerImage.complete)sizeViewerImage();}
function openImageViewer(id){viewerItems=state.transfers.filter(t=>t.peerId===peerId&&imageTransfer(t)).sort((a,b)=>a.time-b.time);viewerIndex=viewerItems.findIndex(t=>t.id===id);if(viewerIndex<0)return;viewer.showModal();showViewerImage();$('#viewer-close').focus();}
function stepViewer(delta){const next=viewerIndex+delta;if(next>=0&&next<viewerItems.length){viewerIndex=next;showViewerImage();}}
function zoomViewer(delta){viewerZoom=Math.max(.25,Math.min(4,Math.round((viewerZoom+delta)*100)/100));sizeViewerImage();}
viewerImage.onload=sizeViewerImage;viewerImage.onerror=()=>{viewerImage.hidden=true;$('#viewer-error').hidden=false;};
$('#viewer-close').onclick=()=>viewer.close();$('#viewer-prev').onclick=()=>stepViewer(-1);$('#viewer-next').onclick=()=>stepViewer(1);$('#viewer-zoom-out').onclick=()=>zoomViewer(-.25);$('#viewer-zoom-in').onclick=()=>zoomViewer(.25);
viewer.addEventListener('click',event=>{if(event.target===$('#image-stage')||event.target.classList.contains('viewer-picture'))viewer.close();});
document.addEventListener('keydown',event=>{if(!viewer.open)return;if(event.key==='ArrowLeft'){event.preventDefault();stepViewer(-1);}if(event.key==='ArrowRight'){event.preventDefault();stepViewer(1);}if(event.key==='+'||event.key==='='){event.preventDefault();zoomViewer(.25);}if(event.key==='-'){event.preventDefault();zoomViewer(-.25);}});
viewer.addEventListener('close',()=>{viewerImage.removeAttribute('src');viewerItems=[];});new ResizeObserver(sizeViewerImage).observe($('#image-stage'));
function connectDialog(prefill){if(!state)return;let inspected;
  modal('连接设备',`<p>在另一台电脑打开“手动连接 → 本机信息”，查看连接地址、配对码与设备指纹。</p><div class="manual-own-info"><span>本机配对码</span><strong id="manual-local-code">${esc(state.code)}</strong><button id="manual-local-info" type="button" class="link">本机信息</button></div><label for="pair-host">电脑 IP 地址</label><input id="pair-host" value="${esc(prefill?.host||'')}" placeholder="例如 192.168.1.12"><label for="pair-port">端口</label><input id="pair-port" inputmode="numeric" value="${prefill?.port||''}" placeholder="对方设置中显示的端口"><div id="pair-details" hidden><p id="pair-device"></p><p>请与对方设置中的证书指纹逐字核对：</p><code id="pair-fingerprint"></code><label><input type="checkbox" id="pair-verified"> 已核对，与对方设备显示的一致</label><label for="pair-code">对方的六位配对码</label><input id="pair-code" inputmode="numeric" maxlength="6" autocomplete="off"></div>`,'查找设备',async()=>{
    const host=$('#pair-host').value.trim(),port=Number($('#pair-port').value);if(!inspected){inspected=await api.inspect(host,port);if(inspected.id===state.id)throw Error('这是当前电脑，请输入另一台电脑的地址');$('#pair-details').hidden=false;$('#pair-device').textContent=`找到：${inspected.name}`;$('#pair-fingerprint').textContent=inspected.fingerprint;$('#pair-host').disabled=$('#pair-port').disabled=true;$('#modal-submit').textContent='配对并连接';$('#pair-code').focus();return;}
    if(!$('#pair-verified').checked)throw Error('请先核对设备证书指纹');if(!/^\d{6}$/.test($('#pair-code').value))throw Error('请输入六位配对码');const id=await api.pair({host,port,fingerprint:inspected.fingerprint,code:$('#pair-code').value});$('#modal').close();await refresh();selectPeer(id);toast('配对成功，可以开始传输');
  });$('#manual-local-info').onclick=()=>{$('#modal').close();showLocalDevice();};}
$('#manual-connect').onclick=()=>connectDialog();
$('#refresh-devices').onclick=()=>triggerRefreshDevices();
$('#screenshot').onclick=()=>attempt(()=>api.capture());
let screenshotHintTimer;
const screenshotAnchor=$('#screenshot').closest('.tooltip-anchor');
function hideScreenshotHint(){clearTimeout(screenshotHintTimer);$('#screenshot-hint').hidden=true;}
function showScreenshotHint(){clearTimeout(screenshotHintTimer);screenshotHintTimer=setTimeout(()=>$('#screenshot-hint').hidden=false,250);}
screenshotAnchor.addEventListener('mouseenter',showScreenshotHint);
screenshotAnchor.addEventListener('mouseleave',()=>{if(document.activeElement!==$('#screenshot'))hideScreenshotHint();});
$('#screenshot').addEventListener('focus',showScreenshotHint);$('#screenshot').addEventListener('blur',hideScreenshotHint);
$('#screenshot').addEventListener('click',hideScreenshotHint);
document.addEventListener('keydown',event=>{if(event.key==='Escape')hideScreenshotHint();});

function renderAttachments(){$('#attachments').innerHTML=attachments.map((a,i)=>`<div class="attachment"><button data-remove="${i}" aria-label="移除 ${esc(a.name)}">${icon('x')}</button>${a.url?`<img src="${a.url}" alt="待发送截图">`:icon('file')}<span>${esc(a.name)}</span></div>`).join('');$('#attachments').querySelectorAll('button').forEach(b=>b.onclick=()=>{attachments.splice(Number(b.dataset.remove),1);renderAttachments();});}
async function attach(kind){const files=await api.pick(kind);attachments.push(...files.map(p=>({path:p,name:basename(p)})));renderAttachments();}
$('#attach-file').onclick=()=>attempt(()=>attach('file'));$('#attach-folder').onclick=()=>attempt(()=>attach('directory'));
let composerAnimation=null,composerScrollFrame=0;
const composerReducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
function resizeComposer(){
  const input=$('#message');if(!input.getClientRects().length)return;
  const timeline=$('#timeline'),atBottom=timeline.scrollHeight-timeline.clientHeight-timeline.scrollTop<32;
  const from=input.getBoundingClientRect().height;
  composerAnimation?.cancel();composerAnimation=null;cancelAnimationFrame(composerScrollFrame);
  const style=getComputedStyle(input),line=parseFloat(style.lineHeight),padding=parseFloat(style.paddingTop)+parseFloat(style.paddingBottom);
  const min=line+padding,max=line*5+padding;
  input.style.height='auto';const content=input.scrollHeight,target=Math.min(max,Math.max(min,content));
  input.style.height=target+'px';input.style.overflowY=content>max?'auto':'hidden';
  if(!composerReducedMotion.matches&&Math.abs(from-target)>.5){
    const animation=input.animate([{height:from+'px'},{height:target+'px'}],{duration:180,easing:'cubic-bezier(.2,.8,.2,1)'});
    composerAnimation=animation;
    const followBottom=()=>{if(composerAnimation!==animation)return;if(atBottom)timeline.scrollTop=timeline.scrollHeight;composerScrollFrame=requestAnimationFrame(followBottom);};
    followBottom();
    animation.onfinish=()=>{if(composerAnimation!==animation)return;composerAnimation=null;cancelAnimationFrame(composerScrollFrame);if(atBottom)timeline.scrollTop=timeline.scrollHeight;};
  }else if(atBottom)timeline.scrollTop=timeline.scrollHeight;
}
composerReducedMotion.addEventListener('change',resizeComposer);
$('#message').addEventListener('input',resizeComposer);
let composerWidth=0;
const composerResize=new ResizeObserver(entries=>{const width=entries[0].contentRect.width;if(width&&width!==composerWidth){composerWidth=width;resizeComposer();}});
composerResize.observe($('.composer'));
const composer=$('.composer'),dropOverlay=$('#drop-overlay');
let dragDepth=0;
const isFileDrag=e=>Array.from(e.dataTransfer?.types||[]).includes('Files');
function showDropOverlay(){
  const peer=state?.peers?.find(p=>p.id===peerId);
  if(peer){
    dropOverlay.classList.remove('is-blocked');
    $('#drop-overlay-title').textContent=`松手添加到待发送列表`;
    $('#drop-overlay-desc').textContent=view==='chat'?`将发送给 ${peer.name}`:`松手后将自动切回与 ${peer.name} 的聊天窗口`;
  }else{
    dropOverlay.classList.add('is-blocked');
    $('#drop-overlay-title').textContent='请先选择一台已配对设备';
    $('#drop-overlay-desc').textContent='在首页点击已配对设备进入聊天后，即可拖入窗口任意位置发送文件';
  }
  dropOverlay.hidden=false;
  composer.classList.add('drag-over');
}
function hideDropOverlay(){
  dragDepth=0;
  dropOverlay.hidden=true;
  composer.classList.remove('drag-over');
}
window.addEventListener('dragenter',e=>{
  if(!isFileDrag(e))return;
  e.preventDefault();
  dragDepth++;
  showDropOverlay();
});
window.addEventListener('dragover',e=>{
  if(!isFileDrag(e))return;
  e.preventDefault();
  if(e.dataTransfer)e.dataTransfer.dropEffect=peerId?'copy':'none';
  if(dropOverlay.hidden)showDropOverlay();
});
window.addEventListener('dragleave',e=>{
  if(!isFileDrag(e))return;
  dragDepth=Math.max(0,dragDepth-1);
  if(dragDepth===0||!e.relatedTarget)hideDropOverlay();
});
window.addEventListener('drop',e=>{
  if(!isFileDrag(e))return;
  e.preventDefault();
  hideDropOverlay();
  if(!peerId)return toast('请先选择一台已配对设备再拖入文件','error');
  let added=0;
  for(const f of e.dataTransfer.files){
    const p=api.filePath(f);
    if(p&&!attachments.some(a=>a.path===p)){attachments.push({path:p,name:f.name});added++;}
  }
  if(added){
    renderAttachments();
    if(view!=='chat')navigate('chat');
    $('#message').focus();
  }
});
window.addEventListener('blur',hideDropOverlay);
$('#message').addEventListener('paste',async e=>{if([...e.clipboardData.items].some(i=>i.type.startsWith('image/'))){e.preventDefault();await attempt(async()=>{const image=await api.pasteImage();if(image){attachments.push(image);renderAttachments();}});}});
$('#message').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();$('#send').click();}});
$('#send').onclick=async()=>{if($('#send').disabled)return;$('#send').disabled=true;const target=peerId,text=$('#message').value,files=[...attachments];try{let sentMsg=null;if(text.trim())sentMsg=await api.message(target,text);if(files.length)await api.send(target,files.map(f=>f.path));$('#message').value='';resizeComposer();attachments=[];renderAttachments();await refresh();if(sentMsg?.status==='失败')toast(sentMsg.error||'消息发送失败','error');}catch(e){toast(errorText(e),'error');}finally{$('#send').disabled=false;}};

function historyFiles(){return state.transfers.filter(t=>locationKey==='sent'?t.direction==='out':t.direction==='in').map(t=>({...t,key:t.id,modified:t.time,source:state.peers.find(p=>p.id===t.peerId)?.name||'已解除配对设备'}));}
async function loadFiles(){const nonce=++listNonce;selected.clear();page=1;renderLocations();$('#file-empty').hidden=false;$('#file-empty').innerHTML=empty('正在读取文件','请稍候…');try{const data=currentRoot?await api.list(currentRoot):historyFiles();if(nonce!==listNonce)return;fileData=data.map(f=>({...f,key:f.key||f.path}));renderTable();}catch(e){if(nonce!==listNonce)return;fileData=[];$('#file-rows').innerHTML='';$('#file-empty').hidden=false;$('#file-empty').innerHTML=empty('无法读取目录',errorText(e),'<button id="retry-list" class="button">重试</button>');$('#retry-list').onclick=loadFiles;}}
function renderLocations(){$('#locations').innerHTML=[['received','收到的文件'],['sent','发送记录'],...state.roots.map(r=>[r,basename(r)])].map(([id,name])=>`<button data-location="${esc(id)}" class="${locationKey===id?'active':''}">${esc(name)}</button>`).join('');$('#locations').querySelectorAll('button').forEach(b=>b.onclick=()=>{locationKey=b.dataset.location;currentRoot=['received','sent'].includes(locationKey)?'':locationKey;loadFiles();});
  $('#breadcrumb').innerHTML=currentRoot?`<button id="folder-up" class="link">${icon('up')}上一级</button><span>${esc(currentRoot)}</span><button id="remove-root" class="link">移除目录</button>`:'<span>文件日期按传输时间筛选；本地目录按修改时间筛选。</span>';
  $('#folder-up')?.addEventListener('click',()=>{if(currentRoot===locationKey)return;currentRoot=currentRoot.replace(/[\\/][^\\/]+[\\/]?$/,'');loadFiles();});$('#remove-root')?.addEventListener('click',()=>confirmAction('移除本地目录',`停止在Lantern中显示 ${locationKey}，磁盘上的文件会保留。`,'移除目录',async()=>{await api.roots('remove',locationKey);await refresh();locationKey='received';currentRoot='';await loadFiles();}));}
function typeOf(f){if(f.isDirectory)return 'folder';const ext=f.name.split('.').pop().toLowerCase();if(['png','jpg','jpeg','gif','webp','bmp','heic'].includes(ext))return 'image';if(['pdf','txt','doc','docx','xls','xlsx','ppt','pptx','md','csv'].includes(ext))return 'document';if(['mp4','mov','avi','mkv','webm'].includes(ext))return 'video';if(['zip','7z','rar','tar','gz'].includes(ext))return 'archive';return 'other';}
function filtered(){return fileData.filter(f=>(!filters.q||f.name.toLocaleLowerCase().includes(filters.q.toLocaleLowerCase()))&&(!filters.type||typeOf(f)===filters.type)&&(!filters.status||f.status===filters.status)&&(!filters.days||Date.now()-f.modified<Number(filters.days)*86400000)&&(!filters.size||(filters.size==='large'?f.size>104857600:f.size<=104857600))).sort((a,b)=>(ascending?1:-1)*a.name.localeCompare(b.name,'zh-CN',{numeric:true}));}
function actionable(f){return !!f.path&&(currentRoot||f.direction==='out'||f.status==='已完成');}
function renderTable(){const list=filtered();page=Math.max(1,Math.min(page,Math.ceil(list.length/50)||1));const rows=list.slice((page-1)*50,page*50);for(const key of selected)if(!fileData.some(f=>f.key===key&&actionable(f)))selected.delete(key);
  $('#file-rows').innerHTML=rows.map(f=>`<tr class="${selected.has(f.key)?'row-selected':''}"><td><input type="checkbox" data-select="${esc(f.key)}" ${selected.has(f.key)?'checked':''} ${actionable(f)?'':'disabled'} aria-label="选择 ${esc(f.name)}"></td><td class="file-name"><button data-file="${esc(f.key)}" ${actionable(f)?'':'disabled'}><span class="file-badge">${icon(f.isDirectory?'folder':typeOf(f)==='image'?'image':typeOf(f)==='archive'?'archive':typeOf(f)==='video'?'film':'file')}</span><span title="${esc(f.name)}">${esc(f.name)}</span></button></td><td>${f.isDirectory?'—':size(f.size)}</td><td>${date(f.modified)}</td><td><span class="status ${f.status==='已完成'?'complete':''}">${esc(f.status||'本地')}<br>${esc(f.source||'本机')}</span></td><td>${actionable(f)?`<button class="link" data-reveal="${esc(f.key)}">定位</button><button class="link" data-rename="${esc(f.key)}">重命名</button>`:''}${f.direction==='in'&&f.status==='等待接收'?`<button class="link" data-accept="${f.id}">接收</button><button class="link" data-cancel="${f.id}">拒绝</button>`:''}${f.direction==='out'&&['失败','已中断','已取消'].includes(f.status)?`<button class="link" data-retry="${f.id}">重试</button>`:''}</td></tr>`).join('');
  $('#file-empty').hidden=!!list.length;if(!list.length)$('#file-empty').innerHTML=empty(fileData.length?'没有匹配的文件':'这里还没有文件',fileData.length?'调整上方搜索或筛选条件。':'收到的文件会显示在这里，也可以添加本地目录。');
  $('#range').textContent=`共 ${list.length} 项${list.length?` · ${(page-1)*50+1}–${Math.min(page*50,list.length)}`:''}`;$('#page-number').textContent=`${page} / ${Math.ceil(list.length/50)||1}`;$('#prev').disabled=page===1;$('#next').disabled=page*50>=list.length;
  $('#selected-count').textContent=selected.size?`已选择 ${selected.size} 项`:'未选择文件';document.querySelectorAll('[data-bulk]').forEach(b=>b.disabled=!selected.size);const selectable=rows.filter(actionable);$('#select-page').checked=!!selectable.length&&selectable.every(f=>selected.has(f.key));$('#select-page').indeterminate=selectable.some(f=>selected.has(f.key))&&!$('#select-page').checked;
  $('#file-rows').querySelectorAll('[data-select]').forEach((b,index)=>b.addEventListener('click',e=>{if(e.shiftKey){const range=rows.slice(Math.min(lastIndex,index),Math.max(lastIndex,index)+1);for(const f of range.filter(actionable))b.checked?selected.add(f.key):selected.delete(f.key);}else b.checked?selected.add(b.dataset.select):selected.delete(b.dataset.select);lastIndex=index;renderTable();}));
  $('#file-rows').querySelectorAll('[data-file]').forEach(b=>b.onclick=()=>{const f=fileData.find(f=>f.key===b.dataset.file);if(f.isDirectory){currentRoot=f.path;loadFiles();}else attempt(()=>api.fileAction('open',[f.path]));});
  $('#file-rows').querySelectorAll('[data-reveal]').forEach(b=>b.onclick=()=>attempt(()=>api.fileAction('reveal',[fileData.find(f=>f.key===b.dataset.reveal).path])));
  $('#file-rows').querySelectorAll('[data-rename]').forEach(b=>b.onclick=()=>{const f=fileData.find(f=>f.key===b.dataset.rename);modal('重命名文件',`<label for="new-name">新名称</label><input id="new-name" value="${esc(basename(f.name))}">`,'重命名',async()=>{await api.fileAction('rename',[f.path],$('#new-name').value);$('#modal').close();await refresh();loadFiles();});});bindTransferActions($('#file-rows'));
}
$('#select-page').onchange=e=>{for(const f of filtered().slice((page-1)*50,page*50).filter(actionable))e.target.checked?selected.add(f.key):selected.delete(f.key);renderTable();};$('#prev').onclick=()=>{page--;renderTable();};$('#next').onclick=()=>{page++;renderTable();};$('#sort-name').onclick=()=>{ascending=!ascending;$('#sort-name').closest('th').setAttribute('aria-sort',ascending?'ascending':'descending');renderTable();};
function changedFilter(){page=1;selected.clear();$('#clear-search').hidden=!filters.q;renderTable();}
$('#search').oninput=e=>{if(e.isComposing)return;filters.q=e.target.value;changedFilter();};$('#search').addEventListener('compositionend',e=>{filters.q=e.target.value;changedFilter();});$('#clear-search').onclick=()=>{$('#search').value='';filters.q='';changedFilter();$('#search').focus();};
for(const [id,key] of [['type-filter','type'],['status-filter','status'],['date-filter','days'],['size-filter','size']])$('#'+id).onchange=e=>{filters[key]=e.target.value;changedFilter();};
$('#add-root').onclick=()=>attempt(async()=>{await api.roots('add');await refresh();await loadFiles();});$('#refresh-files').onclick=loadFiles;
document.querySelectorAll('[data-bulk]').forEach(b=>b.onclick=()=>{const chosen=fileData.filter(f=>selected.has(f.key));const paths=[...new Set(chosen.map(f=>f.path))];if(b.dataset.bulk==='send'){
  modal(`发送 ${paths.length} 项`, `<label for="send-target">接收设备</label><select id="send-target">${state.peers.filter(p=>p.online).map(p=>`<option value="${p.id}" ${p.id===peerId?'selected':''}>${esc(p.name)}</option>`).join('')}</select><p>文件夹会展开为文件传输；空文件夹暂不传输。</p>`,'发送',async()=>{const id=$('#send-target').value;if(!id)throw Error('没有在线设备，请先连接设备');await api.send(id,paths);$('#modal').close();await refresh();selectPeer(id);});return;}
  const action=b.dataset.bulk,run=async()=>{const result=await api.fileAction(action,paths);if(result?.cancelled)return;if(result?.failures?.length)throw Error(`成功 ${result.succeeded} 项，失败 ${result.failures.length} 项：\n`+result.failures.map(f=>`${f.name}：${f.error}`).join('\n'));toast(`已处理 ${result?.succeeded||0} 项`);selected.clear();await loadFiles();};
  if(['trash','move'].includes(action))confirmAction(action==='trash'?'移入回收站':'移动文件',`将所选 ${paths.length} 项${action==='trash'?'移入系统回收站，可通过回收站恢复。':'移动到你接下来选择的目录，原位置将不再保留。'}`,action==='trash'?'移入回收站':'选择目标目录',run);else attempt(run);
});
function updateConnectionDetails(){$('#pairing-code').textContent=state.code;$('#settings-address').textContent=state.addresses.map(a=>`${a}:${state.port}`).join(' / ')||'未找到局域网地址';}
function settingsView(){updateConnectionDetails();$('#device-name').value=state.name;$('#shortcut').value=state.settings.shortcut;$('#auto-receive').checked=state.settings.autoReceive;window.LanternControls?.sync($('#auto-receive'));$('#download-dir').textContent=state.settings.downloadDir;$('#fingerprint').textContent=state.fingerprint;$('#settings-error').textContent=state.shortcutError?errorText(state.shortcutError):'';$('#trusted').innerHTML=state.peers.length?state.peers.map(p=>`<div class="trusted-item"><span class="trusted-device">${icon('monitor')}<span>${esc(p.name)}<small>${esc(p.host)}:${p.port}</small>${!p.online&&p.lastError?`<small class="trusted-error">${esc(errorText(p.lastError))}</small>`:''}</span></span><span class="trusted-state ${p.online?'is-online':p.oneWay?'is-warning':'is-offline'}">${p.online?'在线':p.oneWay?'单向异常':'离线'}</span><button class="button danger" data-forget="${p.id}">解除配对</button></div>`).join(''):'<p>尚未配对任何设备。</p>';$('#trusted').querySelectorAll('button').forEach(b=>b.onclick=()=>confirmAction('解除配对','此设备将无法继续发送消息和文件。重新连接需要再次配对。','解除配对',async()=>{await api.forget(b.dataset.forget);await refresh();settingsView();}));}
const settingsScroller=$('#settings'),settingsAnchors=[...document.querySelectorAll('[data-settings-anchor]')];
function updateSettingsAnchor(){
  if(view!=='settings')return;
  const nav=$('.settings-anchors'),connection=$('#settings-connections');
  const reached=connection.getBoundingClientRect().top<=nav.getBoundingClientRect().bottom+28;
  const atEnd=settingsScroller.scrollTop>0&&settingsScroller.scrollHeight-settingsScroller.scrollTop-settingsScroller.clientHeight<2;
  const current=reached||atEnd?'settings-connections':'settings-general';
  for(const button of settingsAnchors){const active=button.dataset.settingsAnchor===current;button.classList.toggle('active',active);if(active)button.setAttribute('aria-current','location');else button.removeAttribute('aria-current');}
}
settingsScroller.addEventListener('scroll',updateSettingsAnchor,{passive:true});
new ResizeObserver(updateSettingsAnchor).observe(settingsScroller);
for(const button of settingsAnchors)button.onclick=()=>{
  const target=$('#'+button.dataset.settingsAnchor),nav=$('.settings-anchors');
  const top=target.id==='settings-general'?0:target.getBoundingClientRect().top-settingsScroller.getBoundingClientRect().top+settingsScroller.scrollTop-nav.offsetHeight-20;
  settingsScroller.scrollTo({top:Math.max(0,top),behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
};
$('#copy-pairing-code').onclick=async()=>{const button=$('#copy-pairing-code');button.disabled=true;try{const code=await api.copyPairingCode();$('#pairing-code').textContent=code;toast('配对码已复制');}catch(error){toast(errorText(error));}finally{button.disabled=false;}};
$('#choose-download').onclick=()=>attempt(async()=>{state=await api.settings({chooseDir:true});$('#download-dir').textContent=state.settings.downloadDir;});$('#settings-form').onsubmit=async e=>{e.preventDefault();const button=e.submitter;button.disabled=true;try{if(!$('#device-name').value.trim())throw Error('请输入设备名称');state=await api.settings({name:$('#device-name').value,shortcut:$('#shortcut').value,autoReceive:$('#auto-receive').checked});$('#settings-error').textContent='';toast('设置已保存');render();}catch(e){$('#settings-error').textContent=errorText(e);}finally{button.disabled=false;}};
let polling=false;async function refresh(){if(polling)return;polling=true;try{state=await api.snapshot();render();}finally{polling=false;}}
if(api){refresh().catch(e=>toast('启动失败：'+errorText(e)));setInterval(()=>refresh().catch(()=>{}),1000);}else{$('#timeline').innerHTML=empty('请在桌面客户端中打开','使用 npm start 启动Lantern，浏览器预览不具备设备与文件访问能力。');}
