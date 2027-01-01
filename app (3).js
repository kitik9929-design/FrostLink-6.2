(function () {
  'use strict';
  var core = window.FrostLinkCore;
  var pages = ['home','subscriptions','servers','routing','devices','activity','settings'];
  var titles = {home:'Обзор',subscriptions:'Подписки',servers:'Конфигурации',routing:'Маршрутизация',devices:'Устройства',activity:'Активность',settings:'Настройки'};
  var modal = document.getElementById('modal'), toast = document.getElementById('toast'), timer = null;
  var configs = [], selected = null, connected = false, connecting = false;
  var native = window.FrostLinkNative || window.AndroidFrostLink || null;
  function msg(s) { toast.textContent = s; toast.className = 'toast show'; if (timer) clearTimeout(timer); timer = setTimeout(function(){toast.className='toast';}, 3300); }
  function go(p) {
    if (pages.indexOf(p) < 0) return;
    pages.forEach(function(n){ document.getElementById('p-'+n).className='page'+(n===p?' show':''); });
    document.querySelectorAll('[data-page]').forEach(function(b){b.classList.toggle('active',b.getAttribute('data-page')===p);});
    document.getElementById('pageName').textContent=titles[p];
    if (p === 'servers') render();
    window.scrollTo(0,0);
  }
  function open() { modal.className='modal-backdrop open'; document.getElementById('subUrl').focus(); }
  function close() { modal.className='modal-backdrop'; }
  function log(title, description) {
    var row=document.createElement('div'), dot=document.createElement('i'), span=document.createElement('span'), bold=document.createElement('b'), small=document.createElement('small'), time=document.createElement('time');
    row.className='log'; dot.textContent='●'; bold.textContent=title; small.textContent=description; time.textContent='СЕЙЧАС'; span.appendChild(bold); span.appendChild(small); row.appendChild(dot); row.appendChild(span); row.appendChild(time); document.getElementById('logs').insertBefore(row,document.getElementById('logs').firstChild);
  }
  function persist() {
    try { localStorage.setItem('frostlink-configs-v2', JSON.stringify(configs)); localStorage.setItem('frostlink-selected-v2', selected || ''); }
    catch (_) { msg('Не удалось сохранить профили. Освободи место в хранилище.'); }
  }
  function load() {
    try {
      var v = JSON.parse(localStorage.getItem('frostlink-configs-v2') || 'null');
      if (!Array.isArray(v)) v = JSON.parse(localStorage.getItem('frostlink-configs-v1') || '[]');
      configs = Array.isArray(v) ? v : [];
      configs = configs.map(function (p) { if (p && p.raw && !p.type) { try { var parsed=core.parseUri(p.raw); parsed.id=p.id||core.safeId(); return parsed; } catch (_) { return null; } } p.id=p.id||core.safeId(); return p; }).filter(Boolean);
      selected = localStorage.getItem('frostlink-selected-v2') || localStorage.getItem('frostlink-selected-v1') || null;
      if (!configs.some(function(p){return p.id===selected;})) selected = configs.length ? configs[0].id : null;
    } catch (_) { configs=[]; selected=null; }
  }
  function getSelected() { return configs.filter(function(p){return p.id===selected;})[0] || null; }
  function summary() {
    var n=configs.length;
    document.getElementById('diagSubs').textContent=String(n);
    document.getElementById('subSummaryName').textContent=n?n+' профилей готово':'Подписка не добавлена';
    document.getElementById('subSummaryInfo').textContent=n?'Профили сохранены на этом устройстве.':'Добавь ссылку подписки или отдельный профиль.';
    document.getElementById('subscriptionName').textContent=n?'Мои конфигурации':'Пока пусто';
    document.getElementById('subscriptionStatus').textContent=n?'Импортировано профилей: '+n:'Добавь URL или отдельную ссылку.';
    renderQuick();
  }
  function renderQuick() {
    var root=document.getElementById('quickServers'); if(!root)return; root.innerHTML='';
    configs.slice(0,3).forEach(function(p){var a=document.createElement('article'),b=document.createElement('b'),sm=document.createElement('small'),tag=document.createElement('span');a.className='panel quick-server';b.textContent=p.name;sm.textContent=p.type.toUpperCase()+' · '+p.server+(p.port?':'+p.port:'');tag.className='pill '+(p.id===selected?'good':'');tag.textContent=p.id===selected?'Выбран':'Профиль';a.appendChild(b);a.appendChild(sm);a.appendChild(tag);a.addEventListener('click',function(){selected=p.id;persist();render();summary();msg('Профиль выбран.');});root.appendChild(a);});
    if (!configs.length) {var e=document.createElement('div');e.className='empty-hint';e.textContent='После импорта здесь появятся твои серверы.';root.appendChild(e);}
  }
  function render() {
    var list=document.getElementById('serverList'); if(!list)return; list.innerHTML='';
    var q=(document.getElementById('serverSearch').value||'').toLowerCase(), shown=0;
    configs.forEach(function(p){if(q && (p.name+' '+p.type+' '+p.server).toLowerCase().indexOf(q)<0)return;shown++;
      var card=document.createElement('article'),main=document.createElement('div'),b=document.createElement('b'),sm=document.createElement('small'),actions=document.createElement('div'),select=document.createElement('button'),del=document.createElement('button');
      card.className='panel server-card';main.className='server-main';b.textContent=p.name;sm.textContent=p.type.toUpperCase()+' · '+p.server+':'+p.port;main.appendChild(b);main.appendChild(sm);actions.className='server-actions';select.className=p.id===selected?'primary':'secondary';select.textContent=p.id===selected?'Выбран':'Выбрать';select.setAttribute('data-select',p.id);del.className='ghost';del.textContent='Удалить';del.setAttribute('data-delete',p.id);actions.appendChild(select);actions.appendChild(del);card.appendChild(main);card.appendChild(actions);list.appendChild(card);
    });
    if(!shown){var e=document.createElement('div');e.className='panel empty-state';var h=document.createElement('h2'),p=document.createElement('p');h.textContent=configs.length?'Ничего не найдено':'Пока нет профилей';p.textContent=configs.length?'Измени поисковый запрос.':'Импортируй подписку или отдельную ссылку.';e.appendChild(h);e.appendChild(p);list.appendChild(e);}
  }
  function importText(raw, name, replaceSource) {
    var items=core.parseSubscription(raw), rejected=(items.meta&&items.meta.rejected)||0;
    if(replaceSource) configs=configs.filter(function(p){return p.sourceName!==(name||'Импорт');});
    items.forEach(function(p){p.id=core.safeId();p.sourceName=name||'Импорт';p.name=p.name||p.server;configs.push(p);if(!selected)selected=p.id;});
    if(!configs.some(function(p){return p.id===selected;})) selected=items[0]?items[0].id:null;
    persist(); summary(); render(); close(); document.getElementById('subUrl').value='';
    log('Импорт профилей',items.length+' добавлено'+(rejected?' · пропущено: '+rejected:''));
    msg('Добавлено профилей: '+items.length+(rejected?' · пропущено строк: '+rejected:''));go('servers');
  }
  async function fetchSubscription(url) {
    if (native && typeof native.importSubscription === 'function') return await native.importSubscription(url);
    var r=await fetch(url,{headers:{'Accept':'text/plain, text/*, */*'}}); if(!r.ok)throw new Error('HTTP '+r.status); return await r.text();
  }
  async function save() {
    var name=document.getElementById('subName').value.trim()||'Моя подписка',raw=document.getElementById('subUrl').value.trim();
    if(!raw){msg('Вставь URL или ссылку конфигурации.');return;}
    if(/^http:\/\//i.test(raw)){msg('Ссылки подписки должны использовать HTTPS.');return;}
    var sourceUrl=/^https:\/\//i.test(raw)?raw:'';
    try {
      if(sourceUrl){msg('Загружаю подписку…');raw=await fetchSubscription(sourceUrl);if(!raw.trim())throw new Error('Подписка вернула пустой ответ.');}
      importText(raw,sourceUrl?name:'Импорт',!!sourceUrl);
      if(sourceUrl){try{localStorage.setItem('frostlink-subscription-url-v2',sourceUrl);localStorage.setItem('frostlink-subscription-name-v2',name);}catch(_) {}}
      // A manual profile import must not erase the saved URL of an existing subscription.
    } catch(e) { msg(e.message||'Импорт не удался.'); }
  }
  async function refreshSubscription() {
    var url='';try{url=localStorage.getItem('frostlink-subscription-url-v2')||'';}catch(_){}
    if(!url){msg('Сначала импортируй подписку по URL.');return;}
    try{
      msg('Обновляю подписку…');
      var raw=await fetchSubscription(url),fresh=core.parseSubscription(raw),oldSelected=getSelected();
      var sourceName=localStorage.getItem('frostlink-subscription-name-v2')||'Обновлённая подписка';
      var previousKey=oldSelected?oldSelected.type+'|'+oldSelected.server+'|'+oldSelected.port+'|'+(oldSelected.username||oldSelected.uuid||''):'';
      var retained=configs.filter(function(p){return p.sourceName!==sourceName;});
      fresh=fresh.map(function(p){p.id=core.safeId();p.sourceName=sourceName;return p;});
      var preserved=fresh.filter(function(p){return previousKey && (p.type+'|'+p.server+'|'+p.port+'|'+(p.username||p.uuid||'') )===previousKey;})[0];
      var selectedRetained=retained.filter(function(p){return oldSelected && p.id===oldSelected.id;})[0];
      configs=retained.concat(fresh);
      selected=preserved?preserved.id:(selectedRetained?selectedRetained.id:(fresh[0]?fresh[0].id:(retained[0]?retained[0].id:null)));
      persist();summary();render();log('Подписка обновлена',fresh.length+' профилей');msg('Профилей обновлено: '+fresh.length);
    } catch(e){msg(e.message||'Не удалось обновить подписку.');}
  }
  function setConnectionState(active, pending, detail) {
    connected=!!active; connecting=!!pending;
    var state=document.getElementById('connectionState'),title=document.getElementById('connectTitle'),desc=document.getElementById('connectDesc'),btn=document.getElementById('connectBtn');
    state.textContent=connecting?'Запуск…':(connected?'Активно':'Не подключено');state.className='pill '+(connected?'good':(connecting?'warn':'warn'));
    var coreState=document.getElementById('coreStateText');if(coreState)coreState.textContent=connecting?'Запуск':(connected?'Запущено':'Остановлено');
    var diagCore=document.getElementById('diagCoreState'),diagCoreDetail=document.getElementById('diagCoreDetail');
    if(diagCore)diagCore.textContent=connecting?'Запуск…':(connected?'Активен':'Остановлено');
    if(diagCoreDetail)diagCoreDetail.textContent=detail||(connected?'Локальный туннель/прокси запущен; доступность удалённого сервера отдельно не проверена.':'Ожидает подключения');
    var diagNetwork=document.getElementById('diagNetworkState'),diagNetworkDetail=document.getElementById('diagNetworkDetail');
    if(diagNetwork)diagNetwork.textContent=connected?'Локальный вход активен':'Не проверена';
    if(diagNetworkDetail)diagNetworkDetail.textContent=connected?'Проверка IP/DNS и удалённого узла не выполняется':'Нет активного сетевого теста';
    title.textContent=connecting?'Запускаем ядро':(connected?'FrostLink работает':'Всё готово к настройке');
    desc.textContent=detail||(connected?'Локальное ядро запущено. Проверка доступности удалённого сервера зависит от твоей конфигурации.':'Выбери сервер и подключись.');
    btn.innerHTML=connected?'Отключить <b>×</b>':(connecting?'Подключаем…':'Подключить <b>↗</b>');
    btn.disabled=connecting;
  }
  async function connect() {
    if(connected){try{if(native&&native.disconnect)await native.disconnect();setConnectionState(false,false);log('Отключено','Сетевой движок остановлен.');msg('Отключено.');}catch(e){msg(e.message||'Не удалось отключиться.');}return;}
    var p=getSelected();if(!p){go('subscriptions');msg('Сначала добавь конфигурацию.');return;}
    if(!native||typeof native.connect!=='function'){msg('Открой FrostLink в приложении Android или Windows. Веб-режим не создаёт VPN.');return;}
    try{
      setConnectionState(false,true,'Проверяем профиль и запускаем Xray-core.');
      var platform=(typeof native.getPlatform==='function'?native.getPlatform():native.platform)==='android'?'android':'windows-proxy';
      var cfg=core.buildXrayConfig(p,platform);
      var result=await native.connect(platform==='android'?JSON.stringify(cfg):cfg);
      if(typeof result==='string'){try{result=JSON.parse(result);}catch(_){}}
      if(result&&result.ok===false)throw new Error(result.error||'Не удалось запустить движок.');
      if(result&&result.pending){setConnectionState(false,true,'Ожидаем разрешение Android и запуск VPN-службы.');return;}
      setConnectionState(true,false,platform==='android'?'Системный VPN-туннель активен.':'Работает системный HTTP-прокси Windows. Некоторые программы могут не использовать системный прокси.');
      log('Сетевое ядро запущено',platform==='android'?'Android VPN':'Windows system proxy');
      msg('FrostLink запущен.');
    }catch(e){setConnectionState(false,false,'Проверь профиль и разрешение VPN.');log('Ошибка запуска',e.message||'Неизвестная ошибка');msg(e.message||'Не удалось подключиться.');}
  }

  function updateDeviceInfo() {
    var title=document.getElementById('deviceName'),detail=document.getElementById('deviceInfo');
    if(!title||!detail)return;
    var name='Веб-предпросмотр';
    if(native&&typeof native.getDeviceName==='function') { try { name=native.getDeviceName(); } catch(_) {} }
    else if(native&&((typeof native.getPlatform==='function'?native.getPlatform():native.platform)==='windows')) name='Windows ПК';
    else if(native&&((typeof native.getPlatform==='function'?native.getPlatform():native.platform)==='android')) name='Android устройство';
    title.textContent=name;
    detail.textContent=name==='Веб-предпросмотр'?'Локальный интерфейс без сетевого VPN-движка.':'Профили сохранены локально на этом устройстве.';
  }
  function savePreference(key,value) { try { localStorage.setItem('frostlink-pref-'+key,value?'1':'0'); } catch(_) {} }
  function loadPreferences() {
    function pref(key,def){try{var v=localStorage.getItem('frostlink-pref-'+key);return v===null?def:v==='1';}catch(_){return def;}}
    var winter=document.getElementById('winter'),motion=document.getElementById('reduceMotion'),compact=document.getElementById('compact');
    if(winter){winter.checked=pref('winter',true);document.body.classList.toggle('winter-off',!winter.checked);}
    if(motion){motion.checked=pref('motion',false);document.body.classList.toggle('reduce-motion',motion.checked);}
    if(compact){compact.checked=pref('compact',false);document.body.classList.toggle('compact',compact.checked);}
    if(pref('tv',false)){document.body.classList.add('tv-mode');var b=document.getElementById('tvBtn'),t=document.getElementById('tvSetting');if(b)b.textContent='▣ Обычный режим';if(t)t.textContent='Выключить';}
  }

  function bind() {
    document.querySelectorAll('[data-page]').forEach(function(b){b.addEventListener('click',function(){go(b.getAttribute('data-page'));});});
    document.querySelectorAll('[data-go]').forEach(function(b){b.addEventListener('click',function(){go(b.getAttribute('data-go'));});});
    ['addSub','pasteBtn','manualBtn'].forEach(function(id){var e=document.getElementById(id);if(e)e.addEventListener('click',open);});
    document.getElementById('close').addEventListener('click',close);document.getElementById('save').addEventListener('click',save);
    document.getElementById('refreshSub').addEventListener('click',refreshSubscription);document.getElementById('exportBtn').addEventListener('click',function(){if(!configs.length){msg('Сначала добавь профили.');return;}var b=new Blob([configs.map(function(p){return p.raw;}).join('\n')],{type:'text/plain;charset=utf-8'}),u=URL.createObjectURL(b),a=document.createElement('a');a.href=u;a.download='frostlink-profiles.txt';a.click();setTimeout(function(){URL.revokeObjectURL(u);},1000);msg('Файл экспорта подготовлен. В нём есть приватные ключи.');});
    document.getElementById('connectBtn').addEventListener('click',connect);
    document.getElementById('serverSearch').addEventListener('input',render);
    document.getElementById('serverList').addEventListener('click',function(e){var id=e.target.getAttribute('data-select'),del=e.target.getAttribute('data-delete');if(id){selected=id;persist();render();summary();}if(del){configs=configs.filter(function(p){return p.id!==del;});if(selected===del)selected=configs.length?configs[0].id:null;persist();render();summary();msg('Профиль удалён.');}});
    document.getElementById('qrImportBtn').addEventListener('click',function(){
      if(native && typeof native.scanQr==='function') { try { native.scanQr(); } catch(e) { msg(e.message||'Не удалось открыть камеру.'); } }
      else msg('Сканирование QR доступно в Android-приложении. На этом устройстве можно показать код профиля.');
    });
    document.getElementById('generateQrBtn').addEventListener('click',generateQr);
    document.getElementById('pairInfo').addEventListener('click',function(){msg('Это офлайн-перенос одного выбранного профиля. QR содержит секрет доступа — держи экран в приватном месте.');});
    document.getElementById('clearLogs').addEventListener('click',function(){document.getElementById('logs').innerHTML='';msg('Журнал очищен.');});
    document.getElementById('tvBtn').addEventListener('click',toggleTv);document.getElementById('tvSetting').addEventListener('click',toggleTv);
    document.getElementById('winter').addEventListener('change',function(e){document.body.classList.toggle('winter-off',!e.target.checked);savePreference('winter',e.target.checked);});
    document.getElementById('reduceMotion').addEventListener('change',function(e){document.body.classList.toggle('reduce-motion',e.target.checked);savePreference('motion',e.target.checked);});
    document.getElementById('compact').addEventListener('change',function(e){document.body.classList.toggle('compact',e.target.checked);savePreference('compact',e.target.checked);});
    modal.addEventListener('click',function(e){if(e.target===modal)close();});
    document.addEventListener('keydown',function(e){if(e.key==='Escape')close();if(document.body.classList.contains('tv-mode')&&['ArrowDown','ArrowRight','ArrowUp','ArrowLeft'].indexOf(e.key)>=0){var a=Array.prototype.slice.call(document.querySelectorAll('.page.show button,.top button,.sidebar button'));if(!a.length)return;var i=a.indexOf(document.activeElement),d=(e.key==='ArrowDown'||e.key==='ArrowRight')?1:-1;a[(i+d+a.length)%a.length].focus();e.preventDefault();}});
  }
  async function generateQr(){
    var p=getSelected();
    if(!p){msg('Сначала выбери конфигурацию.');go('servers');return;}
    if(!native || typeof native.makeQr!=='function'){msg('Генерация QR доступна в приложении Android или Windows.');return;}
    try{
      var data=await native.makeQr('FROSTLINK1:'+core.encodeB64(p.raw));
      if(typeof data!=='string' || data.indexOf('data:image/png;base64,')!==0) throw new Error('Приложение не вернуло QR-изображение.');
      var img=document.getElementById('qrImage');
      img.src=data;img.hidden=false;
      document.getElementById('qrPlaceholder').hidden=true;
      document.getElementById('qrCaption').textContent='Профиль «'+p.name+'» · отсканируй камерой телефона в FrostLink.';
      msg('QR профиля готов. Не показывай код посторонним.');
    }catch(e){msg(e.message||'Не удалось создать QR.');}
  }
  function toggleTv(){document.body.classList.toggle('tv-mode');var on=document.body.classList.contains('tv-mode');document.getElementById('tvBtn').textContent=on?'▣ Обычный режим':'▣ ТВ-режим';document.getElementById('tvSetting').textContent=on?'Выключить':'Включить';savePreference('tv',on);msg(on?'ТВ-режим включён.':'Обычный режим включён.');}
  window.FrostLinkUI={
    setConnected:function(v,detail){setConnectionState(!!v,false,detail);},
    showMessage:msg,
    acceptQr:function(payload){
      try{
        var value=String(payload||''),prefix='FROSTLINK1:';
        if(value.indexOf(prefix)===0) value=core.decodeB64(value.slice(prefix.length));
        if(!value) throw new Error('QR-код пустой.');
        importText(value,'QR с устройства',false);
        log('QR-перенос','Профиль получен с другого устройства.');
      }catch(e){msg(e.message||'QR-код не распознан.');}
    }
  };
  if(native && typeof native.onStatus==='function') native.onStatus(function(ev){
    if(!ev)return;
    if(ev.state==='starting') setConnectionState(false,true,ev.detail||'Запуск Xray-core…');
    else if(ev.state==='connected') setConnectionState(true,false,ev.detail||'Системный прокси активен.');
    else setConnectionState(false,false,ev.detail||'Подключение остановлено.');
  });
  bind();load();loadPreferences();updateDeviceInfo();summary();render();go('home');
  if(native && typeof native.getStatus==='function') Promise.resolve(native.getStatus()).then(function(status){
    if(typeof status==='string'){try{status=JSON.parse(status);}catch(_){status={};}}
    if(status && (status.connected || status.state==='connected')) setConnectionState(true,false,status.detail||'Подключение уже активно.');
  }).catch(function(){});

}());
