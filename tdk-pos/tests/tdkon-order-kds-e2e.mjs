import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { withPromotionChrome } from './promotion-admin-browser.mjs';

export async function verifyOrderKdsE2e({base,api,menu,query,login,staffId,firstCookie}) {
  const records=[], visits=[], tables=[], modifierIds=[];
  const tag='ZZE2E'+randomUUID().slice(0,8);
  const pos=await login('POS'),hos=await login('HOS');
  const baselineSettings=await query("SELECT setting_key,setting_value,updated_at,updated_by_staff_id FROM system_settings WHERE setting_key IN ('kds_order_bundle_enabled','kds_order_bundle_minutes')");
  let openingFundId=null,componentParentId=null;
  const call=async(path,{body,cookie=pos,method=body?'POST':'GET',expected=200,headers={}}={})=>{
    const start=performance.now();
    const response=await fetch(new URL(path,base),{method,redirect:'manual',cache:'no-store',signal:AbortSignal.timeout(20000),
      headers:{cookie,...(body?{'content-type':'application/json',origin:base.origin}:{}),...headers},body:body?JSON.stringify(body):undefined});
    const data=await response.json();
    if(expected!==null) assert.equal(response.status,expected,`${path}: ${JSON.stringify(data)}`);
    return {status:response.status,data,elapsedMs:Math.round(performance.now()-start)};
  };
  const run=async(id,purpose,fn)=>{
    if(process.argv.includes('--only-component')&&id!=='ORD-011')return;
    if(process.argv.includes('--only-err2')&&id!=='ERR-002')return;
    if(process.argv.includes('--core-smoke')&&!['ORD-001','COOK-001','BOIL-001','CLOSE-001'].includes(id))return;
    const record={id,purpose,status:'IN_PROGRESS'};records.push(record);
    try {record.evidence=await fn();record.status='PASS';console.log('PASS',id,JSON.stringify(record.evidence));return record.evidence;}
    catch(error){record.status='FAIL';record.error=error.message;console.error('FAIL',id,error.message);throw error;}
    finally{await writeFile(process.argv.includes('--only-component')?'.codex-backups/tdkon-e2e-component-results.json':process.argv.includes('--only-err2')?'.codex-backups/tdkon-e2e-network-results.json':process.argv.includes('--core-smoke')?'.codex-backups/tdkon-e2e-core-smoke-results.json':'.codex-backups/tdkon-order-kds-e2e-results.json',JSON.stringify(records,null,2));}
  };
  const createVisit=async()=>{
    const result=await query('INSERT INTO dining_tables(table_no,capacity,is_active) VALUES (?,4,1)',[tag+tables.length]);
    const tableId=Number(result.insertId);tables.push(tableId);
    const response=await call('/api/table-sessions',{body:{tableId,personCount:2,babyCount:0}});
    const visit={tableId,sessionId:response.data.sessionId};assert.ok(visit.sessionId);visits.push(visit);return visit;
  };
  const order=async(visit,items,cookie=pos,requestId=randomUUID())=>{
    const response=await call(`/api/table-sessions/${visit.sessionId}/orders`,{cookie,body:{requestId,items}});
    assert.ok(response.data.orderId);return {...response,orderId:response.data.orderId,requestId,items};
  };
  const kitchen=async()=> (await api('/api/kitchen')).data.tasks;
  const tasksFor=async orderId=>(await kitchen()).filter(t=>t.orderId===orderId);
  const item=(m,qty=1,options=[])=>({menuId:m.id,qty,options});
  const persisted=async id=>(await query('SELECT * FROM kds_tasks WHERE task_id=?',[id]))[0];
  const action=async(task,act,extra={})=>api(`/api/kitchen/tasks/${task.taskId}`,{body:{action:act,expectedStatus:task.status,expectedChangedAtMs:task.changedAtMs,...extra}});
  const current=async id=>(await kitchen()).find(t=>t.taskId===id);
  let mainVisit,mainTask,timerStartedAt,timerMinutes;
  try {
    const opening=(await query("SELECT setting_value FROM system_settings WHERE setting_key='business_opening_cash_enabled'"))[0];
    if(opening?.setting_value==='1' && !(await query('SELECT cash_opening_fund_id FROM cash_opening_funds WHERE business_date=CURRENT_DATE()')).length) {
      openingFundId=Number((await query('INSERT INTO cash_opening_funds(business_date,created_by_staff_id,updated_by_staff_id) VALUES(CURRENT_DATE(),?,?)',[staffId,staffId])).insertId);
    }
    const pot=await menu('흑돼지김치찌개 E2E','POT',0,1,1),pot2=await menu('참치김치찌개 E2E','POT',0,1,1);
    const egg=await menu('계란말이 E2E','SOLO',0,0,1),fish=await menu('고등어구이 E2E','SOLO',0,0,1);
    const addon=await menu('두부추가 E2E','ADDON',1),componentAddon=await menu('구성첨가 E2E','ADDON',1),component=await menu('구성품 E2E','SOLO',0);
    componentParentId=componentAddon.id;
    await query('INSERT INTO menu_components(parent_menu_id,component_menu_id,qty_per_unit) VALUES (?,?,1)',[componentAddon.id,component.id]);
    for(const label of ['검증선택A','검증선택B']){
      const groupId=Number((await query('INSERT INTO modifier_groups(pos_name,is_active) VALUES (?,1)',[tag+label])).insertId);modifierIds.push(groupId);
      await query('INSERT INTO menu_modifier_groups(menu_id,modifier_group_id) VALUES (?,?)',[pot.id,groupId]);
    }
    const optionIds=[];
    for(const [index,group] of modifierIds.entries()) optionIds.push(Number((await query('INSERT INTO modifier_options(modifier_group_id,pos_name,price_delta) VALUES (?,?,100)',[group,tag+'옵션'+index])).insertId));
    await run('ORD-001','POS 실제 화면 주문 → 주문 저장 → KDS 영속 task',async()=>{
      mainVisit=await createVisit();
      await withPromotionChrome({base,cookie:pos},async({navigate,wait,click,button,screenshot,evaluate})=>{
        await navigate(`/tdkpos?refreshTables=1&selectedTableId=${mainVisit.tableId}`);
        for(const [m,qty] of [[pot2,1],[egg,2],[addon,1]]){
          const selector=`document.querySelector(${JSON.stringify(`button[aria-label="${m.name} 주문예정에 1개 추가"]`)})`;
          await wait(`document.readyState==='complete' && !!${selector} && !${selector}.disabled`,'POS menu ready');
          for(let i=0;i<qty;i++)await click(selector);
        }
        await wait(`!!(${button('주문')}) && !(${button('주문')}).disabled`,'POS order enabled');
        await evaluate(`(() => {const original=window.fetch.bind(window);window.fetch=async(url,init)=>{
          const response=await original(url,init);if(String(url).endsWith('/orders')&&init?.method==='POST')
            window.e2eOrderResult={status:response.status,data:await response.clone().json()};return response;
        };})()`);
        await click(button('주문'));
        await wait('!!window.e2eOrderResult','POS order response');
        assert.equal((await evaluate('window.e2eOrderResult')).data.success,true,JSON.stringify(await evaluate('window.e2eOrderResult')));
        await screenshot('.codex-backups/tdkon-e2e-pos-order.png');
      });
      let rows=[];for(let n=0;n<40&&!rows.length;n++){rows=await query('SELECT * FROM orders WHERE session_id=?',[mainVisit.sessionId]);if(!rows.length)await delay(100);}
      assert.equal(rows.length,1);assert.equal(Number(rows[0].total_amount),4000);
      const items=await query('SELECT * FROM order_items WHERE order_id=?',[rows[0].order_id]);
      assert.equal(items.find(i=>i.menu_id===egg.id).qty,2);
      const tasks=await tasksFor(rows[0].order_id);assert.ok(tasks.length>=2);
      const eggTask=tasks.find(t=>t.items.some(i=>i.itemId===Number(items.find(i=>i.menu_id===egg.id).order_item_id)));
      assert.equal(eggTask.items.find(i=>i.name===egg.name).qty,2);
      mainTask=tasks.find(t=>t.kind==='POT');assert.ok(mainTask);
      return {orderId:Number(rows[0].order_id),sessionId:mainVisit.sessionId,taskIds:tasks.map(t=>t.taskId),total:4000,eggQty:2};
    });
    await run('COOK-001','실제 주문의 KDS 대표 시작·3초 취소·완료·끓이기 시작',async()=>{
      let info;
      await withPromotionChrome({base,cookie:firstCookie},async({navigate,wait,click,evaluate,screenshot})=>{
        const center=`document.querySelector('[data-kds-menu-task="${mainTask.taskId}"]')`;
        const status=`document.querySelector('[data-kds-status-task="${mainTask.taskId}"]')`;
        await navigate('/tdkkds');await wait(`!!${status} && !${status}.disabled`,'KDS order arrived');
        const eggTask=(await kitchen()).find(t=>t.sessionId===mainVisit.sessionId&&t.items.some(i=>i.name===egg.name));
        assert.ok(await evaluate(`document.querySelector('[data-kds-menu-task="${eggTask.taskId}"]')?.textContent.includes(${JSON.stringify(egg.name+' 2')})`));
        await evaluate(`(() => {window.e2eMutations=[];const original=window.fetch.bind(window);window.fetch=async(url,init)=>{
          const response=await original(url,init);if(init?.method==='POST')window.e2eMutations.push({path:String(url),body:JSON.parse(init.body),status:response.status,result:await response.clone().json()});return response;
        };})()`);
        await click(status);await wait(`${status}?.textContent.includes('조리중') && !${center}.disabled`,'POT cooking');
        for(let n=0;n<40&&(await persisted(mainTask.taskId)).status!=='COOKING';n++)await delay(100);
        assert.equal((await persisted(mainTask.taskId)).status,'COOKING');
        timerMinutes=Math.min(...(await api('/api/kitchen')).data.cookingSettings.boilTimeOptions);
        await click(center);const choice=`document.querySelector('[data-kds-boil-choice="${mainTask.taskId}"]')`;
        await wait(`!!${choice}`,'boil picker');await click(`[...${choice}.querySelectorAll('button')].find(b=>b.textContent.trim()==='${timerMinutes}')`);
        await wait(`${center}?.querySelector('[data-kds-boil-time]')?.textContent.trim()==='${timerMinutes}' && !${status}.disabled`,'boil saved');
        await click(status);await wait(`${status}?.lastElementChild?.textContent==='완료중'`,'3s countdown');await click(status);
        await wait("window.e2eMutations.some(r=>['CANCEL_COMPLETION','CANCEL'].includes(r.body.action)&&r.status===200)",'server confirmed completion cancellation');
        await wait(`${status}?.textContent.includes('조리중') && !${status}.disabled`,'completion cancellation');
        assert.equal((await persisted(mainTask.taskId)).status,'COOKING');
        await click(status);for(let n=0;n<100&&(await persisted(mainTask.taskId)).status!=='DONE';n++)await delay(100);
        const db=await persisted(mainTask.taskId);
        if(db.status!=='DONE'){
          await writeFile('.codex-backups/tdkon-e2e-cook-failure.json',JSON.stringify({database:db,requests:await evaluate('window.e2eMutations')},null,2));
          await screenshot('.codex-backups/tdkon-e2e-cook-failure.png');
        }
        assert.equal(db.status,'DONE');assert.equal(Number(db.post_cook_timer_minutes),timerMinutes);
        assert.equal((await persisted(eggTask.taskId)).status,'WAITING','ordinary egg remains independent of representative completion');
        timerStartedAt=Number(db.post_cook_timer_started_at_ms);assert.ok(timerStartedAt>0);
        info={taskId:mainTask.taskId,minutes:timerMinutes,startedAt:timerStartedAt};
        const store=`[...document.querySelectorAll('button[aria-pressed]')].find(b=>b.textContent.trim().startsWith('매장 '))`;
        await click(store);await wait(`${store}?.getAttribute('aria-pressed')==='true' && !!document.querySelector('[data-kds-table-session="${mainVisit.sessionId}"]')`,'store data loaded');
        await screenshot('.codex-backups/tdkon-e2e-store-boiling.png');
        assert.ok(await evaluate(`document.body.textContent.includes(${JSON.stringify(pot2.name)})`));
      });
      return info;
    });
    for(const [id,requested] of [
      ['ORD-002',[item(pot)]],['ORD-003',[item(pot,2)]],['ORD-004',[item(pot),item(pot2)]],['ORD-005',[item(pot,3)]],
      ['ORD-006',[item(egg,2)]],['ORD-007',[item(egg),item(fish)]],['ORD-008',[item(pot),item(addon),item(egg),item(fish)]],
      ['ORD-009',[item(componentAddon,2)]],['ORD-010',[item(addon)]],
    ]) await run(id,'실제 주문 API 수량·메뉴 조합·task 항목 정합성',async()=>{
      const visit=await createVisit(),saved=await order(visit,requested);
      const originals=await query("SELECT * FROM order_items WHERE order_id=? ORDER BY order_item_id",[saved.orderId]);
      const tasks=await tasksFor(saved.orderId);
      for(const parent of originals.filter(i=>i.item_type!=='COMPONENT')){
        const matches=tasks.flatMap(t=>t.items).filter(i=>i.itemId===Number(parent.order_item_id));
        assert.equal(matches.length,1);assert.equal(matches[0].qty,parent.qty);
      }
      const expected=requested.reduce((sum,i)=>sum+i.qty*1000,0);
      assert.equal(Number((await query('SELECT total_amount FROM orders WHERE order_id=?',[saved.orderId]))[0].total_amount),expected);
      if(id==='ORD-009') {assert.equal(originals.filter(i=>i.item_type==='COMPONENT').length,1);assert.ok(tasks.some(t=>t.items.some(i=>i.kind==='COMPONENT')));}
      return {orderId:saved.orderId,sessionId:visit.sessionId,taskIds:tasks.map(t=>t.taskId),total:expected,items:originals.map(i=>({id:Number(i.order_item_id),qty:i.qty,type:i.item_type}))};
    });
    await run('ORD-011','POT와 COMPONENT 포함 ADDON의 독립 task',async()=>{
      const visit=await createVisit(),saved=await order(visit,[item(pot),item(componentAddon,2)]);
      const tasks=await tasksFor(saved.orderId),root=tasks.find(t=>t.kind==='POT'),independent=tasks.find(t=>t.items.some(i=>i.name===componentAddon.name));
      assert.ok(root&&independent);assert.notEqual(root.taskId,independent.taskId);
      assert.ok(independent.items.some(i=>i.kind==='COMPONENT'));
      await action(root,'STATUS');
      assert.equal((await persisted(independent.taskId)).status,'WAITING');
      if(process.argv.includes('--only-component'))await withPromotionChrome({base,cookie:firstCookie},async({navigate,wait,click,screenshot})=>{
        const center=`document.querySelector('[data-kds-menu-task="${independent.taskId}"]')`,status=`document.querySelector('[data-kds-status-task="${independent.taskId}"]')`;
        await navigate('/tdkkds');await wait(`!!${center} && !${center}.disabled`,'component addon independently clickable');await click(center);
        let state;
        for(let i=0;i<80;i++){state=await current(independent.taskId);if(state.status!=='WAITING')break;await delay(100);}
        assert.ok(['COOKING','DONE'].includes(state.status));
        if(state.status==='COOKING'){
          await delay((state.startUndoWindowMs??3000)+100);await wait(`!!${status} && !${status}.disabled`,'component status enabled');await click(status);
          for(let i=0;i<100&&(await persisted(independent.taskId)).status!=='DONE';i++)await delay(100);
        }
        assert.equal((await persisted(independent.taskId)).status,'DONE');assert.equal((await persisted(root.taskId)).status,'COOKING');
        await screenshot('.codex-backups/tdkon-e2e-component-completed.png');
      });
      return {orderId:saved.orderId,potTask:root.taskId,componentAddonTask:independent.taskId,addonStatus:(await persisted(independent.taskId)).status};
    });
    await run('OPT-001','동일 옵션·순서 변경·중복 옵션 거절과 금액',async()=>{
      const visit=await createVisit(),opts=optionIds.map(modifierOptionId=>({modifierOptionId,qty:1}));
      const a=await order(visit,[item(pot,2,opts)]),b=await order(visit,[item(pot,1,opts.slice().reverse())]);
      const ta=(await tasksFor(a.orderId))[0],tb=(await tasksFor(b.orderId))[0];assert.equal(ta.cookSignature,tb.cookSignature);
      assert.equal(Number((await query('SELECT total_amount FROM orders WHERE order_id=?',[a.orderId]))[0].total_amount),2400);
      const invalid=await call(`/api/table-sessions/${visit.sessionId}/orders`,{body:{items:[item(pot,1,[opts[0],opts[0]])]},expected:400});
      return {orderIds:[a.orderId,b.orderId],signature:ta.cookSignature,duplicateOptionStatus:invalid.status};
    });
    await run('HOS-001','HOS 실제 화면 주문→KDS 독립 메뉴 완료',async()=>{
      const visit=await createVisit(),tableNo=(await query('SELECT table_no FROM dining_tables WHERE table_id=?',[visit.tableId]))[0].table_no;
      await withPromotionChrome({base,cookie:hos},async({navigate,wait,click,evaluate,screenshot})=>{
        await navigate('/hos');const table=`document.querySelector(${JSON.stringify(`[data-hos-table-no="${tableNo}"]`)})`;
        await wait(`!!${table}`,'HOS fixture table');await click(table);
        const add="document.querySelector('button[aria-label=\"주문추가\"]')";await wait(`!!${add}`,'HOS detail');await click(add);
        for(const m of [egg,fish]){
          const target=`document.querySelector(${JSON.stringify(`button[aria-label="${m.name} 장바구니에 1개 추가"]`)})`;
          await wait(`!!${target}`,'HOS menu');await click(target);
        }
        await evaluate(`(() => {const original=window.fetch.bind(window);window.fetch=async(url,init)=>{const response=await original(url,init);
          if(String(url).endsWith('/orders')&&init?.method==='POST')window.hosE2eOrder=await response.clone().json();return response;};})()`);
        const send="document.querySelector('button[aria-label=\"주문전송\"]')";await wait(`!!${send} && !${send}.disabled`,'HOS send');await click(send);
        await wait('!!window.hosE2eOrder','HOS order response');assert.equal((await evaluate('window.hosE2eOrder')).success,true);
        await screenshot('.codex-backups/tdkon-e2e-hos-order.png');
      });
      const saved=(await query('SELECT order_id FROM orders WHERE session_id=?',[visit.sessionId]))[0];assert.ok(saved);
      const tasks=await tasksFor(Number(saved.order_id));assert.equal(tasks.length,2);
      for(const task of tasks){
        await action(task,'STATUS');await delay(3100);const cooking=await current(task.taskId);
        const request=(await action(cooking,'REQUEST_COMPLETION',{completionInputButton:'MENU'})).data;
        await delay(Math.max(3100,(request.completionCountdownSeconds??3)*1000+100));
        await action(cooking,'FINALIZE_COMPLETION',{expectedRequestAtMs:request.requestedAtMs});
        assert.equal((await persisted(task.taskId)).status,'DONE');
      }
      return {orderId:Number(saved.order_id),sessionId:visit.sessionId,taskIds:tasks.map(t=>t.taskId),finalStatus:'DONE'};
    });
    await run('ERR-001','응답 유실 후 같은 requestId 재전송·중복 주문 방지',async()=>{
      const visit=await createVisit(),requestId=randomUUID();
      const first=await order(visit,[item(egg)],pos,requestId); // Treat delivered response as lost; retry only after checking DB.
      assert.equal((await query('SELECT COUNT(*) AS n FROM orders WHERE session_id=?',[visit.sessionId]))[0].n,1);
      const retry=await order(visit,[item(egg)],pos,requestId);assert.equal(retry.orderId,first.orderId);assert.equal(retry.data.duplicate,true);
      const different=await call(`/api/table-sessions/${visit.sessionId}/orders`,{body:{requestId,items:[item(egg,2)]},expected:409});
      return {orderId:first.orderId,retryOrderId:retry.orderId,differentPayloadStatus:different.status};
    });
    await run('ERR-002','실제 POS 화면의 전송 전 실패·서버 저장 후 응답 유실·재주문',async()=>{
      const visit=await createVisit();let evidence;
      await withPromotionChrome({base,cookie:pos},async({navigate,wait,click,button,evaluate,screenshot})=>{
        await navigate(`/tdkpos?refreshTables=1&selectedTableId=${visit.tableId}`);
        const selector=`document.querySelector(${JSON.stringify(`button[aria-label="${egg.name} 주문예정에 1개 추가"]`)})`;
        await wait(`document.readyState==='complete' && !!${selector}`,'POS network fixture ready');await click(selector);
        await evaluate(`(() => {window.e2eMode='before';window.e2eAttempts=[];const original=window.fetch.bind(window);
          window.fetch=async(url,init)=>{if(!String(url).endsWith('/orders')||init?.method!=='POST')return original(url,init);
            window.e2eAttempts.push({mode:window.e2eMode,requestId:JSON.parse(init.body).requestId});
            if(window.e2eMode==='before')throw TypeError('E2E before request');
            const response=await original(url,init);
            if(window.e2eMode==='after'){window.e2eCommitted=await response.clone().json();throw TypeError('E2E response lost after commit');}
            window.e2eReceived=await response.clone().json();return response;
          };})()`);
        await wait(`!!(${button('주문')})`,'network order enabled');await click(button('주문'));
        await wait("window.e2eAttempts.some(a=>a.mode==='before') && document.body.textContent.includes('주문 저장 중 네트워크 오류가 발생했습니다.')",'request-before failure shown');
        assert.equal((await query('SELECT COUNT(*) n FROM orders WHERE session_id=?',[visit.sessionId]))[0].n,0);
        await evaluate("window.e2eMode='after'");await wait(`!!(${button('주문')})`,'retry after DB verified empty');await click(button('주문'));
        await wait("!!window.e2eCommitted && document.body.textContent.includes('주문 저장 중 네트워크 오류가 발생했습니다.')",'committed response loss shown');
        const committed=await evaluate('window.e2eCommitted');assert.equal(committed.success,true);
        assert.equal((await query('SELECT COUNT(*) n FROM orders WHERE session_id=?',[visit.sessionId]))[0].n,1);
        await evaluate("window.e2eMode='normal'");await wait(`!!(${button('주문')})`,'retry after DB verified committed');await click(button('주문'));
        await wait('!!window.e2eReceived','retry response');const retry=await evaluate('window.e2eReceived');
        assert.equal(retry.orderId,committed.orderId);assert.equal(retry.duplicate,true);
        assert.equal((await query('SELECT COUNT(*) n FROM orders WHERE session_id=?',[visit.sessionId]))[0].n,1);
        evidence={sessionId:visit.sessionId,orderId:retry.orderId,attempts:await evaluate('window.e2eAttempts'),duplicate:true};
        await screenshot('.codex-backups/tdkon-e2e-pos-response-loss.png');
      });return evidence;
    });
    await run('MOD-001','실제 부분 수량 취소·금액·task 최신 수량',async()=>{
      const visit=await createVisit(),saved=await order(visit,[item(egg,3),item(pot)]);
      const rows=await query('SELECT order_item_id,menu_id FROM order_items WHERE order_id=?',[saved.orderId]);const eggId=Number(rows.find(r=>r.menu_id===egg.id).order_item_id);
      await call('/api/order-items/cancellations/batch',{body:{currentSessionId:visit.sessionId,reason:'고객 요청',cancellations:[{orderItemId:eggId,qty:1}]}});
      const tasks=await tasksFor(saved.orderId);assert.equal(tasks.flatMap(t=>t.items).find(i=>i.itemId===eggId).qty,2);
      const bill=(await call(`/api/checkouts?tableId=${visit.tableId}&expectedSessionId=${visit.sessionId}`)).data;assert.equal(bill.total,3000);
      return {orderId:saved.orderId,itemId:eggId,remaining:2,bill:bill.total};
    });
    await run('MOD-002','HOS 전체 취소·재주문·취소 task 표시',async()=>{
      const visit=await createVisit(),saved=await order(visit,[item(pot),item(addon)],hos);
      const rows=await query('SELECT order_item_id,qty FROM order_items WHERE order_id=?',[saved.orderId]);
      await call('/api/order-items/cancellations/batch',{cookie:hos,headers:{'x-tdk-program':'HOS'},body:{currentSessionId:visit.sessionId,reason:'고객 요청',cancellations:rows.map(i=>({orderItemId:Number(i.order_item_id),qty:i.qty}))}});
      assert.ok((await tasksFor(saved.orderId)).every(t=>t.cancelled));
      const added=await order(visit,[item(pot)]);assert.ok((await tasksFor(added.orderId)).every(t=>!t.cancelled));
      return {cancelledOrder:saved.orderId,newOrder:added.orderId};
    });
    for(const enabled of [false,true]) await run(enabled?'GRP-001':'GRP-002','실제 추가 주문·묶음 설정과 영속 task ID 보존',async()=>{
      for(const [key,value]of [['kds_order_bundle_enabled',enabled?'1':'0'],['kds_order_bundle_minutes','3']])await query('INSERT INTO system_settings(setting_key,setting_value) VALUES (?,?) ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value)',[key,value]);
      const visit=await createVisit(),a=await order(visit,[item(pot),item(addon)]),b=await order(visit,[item(pot2),item(addon)]),c=await order(visit,[item(egg)]);
      const firstTasks=await tasksFor(a.orderId),secondTasks=await tasksFor(b.orderId);assert.ok(firstTasks.every(t=>t.sessionId===visit.sessionId));
      assert.equal(Boolean(firstTasks[0].orderBundleKey),enabled);assert.equal(Boolean(secondTasks[0].orderBundleKey),enabled);
      const ids=[...firstTasks,...secondTasks].map(t=>t.taskId);assert.deepEqual((await kitchen()).filter(t=>[a.orderId,b.orderId].includes(t.orderId)).map(t=>t.taskId).sort(),ids.sort());
      return {enabled,orderIds:[a.orderId,b.orderId,c.orderId],sessionId:visit.sessionId,taskIds:ids};
    });
    await run('CON-001','실제 POS/HOS 두 직원 동시 추가 주문',async()=>{
      const visit=await createVisit(),results=await Promise.all([order(visit,[item(pot)],pos),order(visit,[item(egg)],hos)]);
      assert.equal(new Set(results.map(r=>r.orderId)).size,2);const tasks=await kitchen();
      assert.equal(tasks.filter(t=>results.some(r=>r.orderId===t.orderId)).length,2);
      return {orders:results.map(r=>r.orderId),sessionId:visit.sessionId};
    });
    await run('ADD-001','조리중·완료 후 추가 주문의 기존 task 불변',async()=>{
      const visit=await createVisit(),first=await order(visit,[item(pot)]),task=(await tasksFor(first.orderId))[0];
      await action(task,'STATUS');const before=await persisted(task.taskId);
      const second=await order(visit,[item(egg)]);assert.deepEqual(await persisted(task.taskId),before);
      assert.equal((await tasksFor(second.orderId))[0].status,'WAITING');
      return {orders:[first.orderId,second.orderId],taskId:task.taskId};
    });
    await run('BOIL-001','실시간 끓이기 종료·새로고침·매장 표시',async()=>{
      const waitUntil=timerStartedAt+(timerMinutes*60+30)*1000;
      while(Date.now()<waitUntil){console.log('BOIL real time remaining seconds',Math.ceil((waitUntil-Date.now())/1000));await delay(Math.min(30000,waitUntil-Date.now()));}
      assert.equal((await persisted(mainTask.taskId)).status,'DONE');
      await withPromotionChrome({base,cookie:firstCookie},async({navigate,wait,click,screenshot,evaluate})=>{
        await navigate('/tdkkds');await wait(`!!document.querySelector('[data-kds-table-session="${mainVisit.sessionId}"]')`,'actual KDS data loaded after boiling');
        const store=`[...document.querySelectorAll('button[aria-pressed]')].find(b=>b.textContent.trim().startsWith('매장 '))`;
        await click(store);await wait(`${store}?.getAttribute('aria-pressed')==='true' && !!document.querySelector('[data-kds-table-session="${mainVisit.sessionId}"]')`,'store tab loaded');
        assert.ok(await evaluate(`document.querySelector('[data-kds-status-task="${mainTask.taskId}"]')?.textContent.includes('조리완료')`));
        await screenshot('.codex-backups/tdkon-e2e-boil-finished.png');
      });
      return {taskId:mainTask.taskId,elapsedSeconds:Math.floor((Date.now()-timerStartedAt)/1000),minutes:timerMinutes};
    });
    await run('CLOSE-001','결제 완료·세션 종료·동일 테이블 새 이용 회차 격리',async()=>{
      const visit=mainVisit;
      for(const waiting of (await kitchen()).filter(t=>t.sessionId===visit.sessionId&&t.status==='WAITING')){
        await action(waiting,'STATUS');await delay(3100);
        const cooking=await current(waiting.taskId);
        const request=(await action(cooking,'REQUEST_COMPLETION',{completionInputButton:'MENU'})).data;
        await delay(Math.max(3100,(request.completionCountdownSeconds??3)*1000+100));
        await action(cooking,'FINALIZE_COMPLETION',{expectedRequestAtMs:request.requestedAtMs});
      }
      const saved={orderId:records.find(r=>r.id==='ORD-001').evidence.orderId};
      assert.ok((await tasksFor(saved.orderId)).every(t=>t.status==='DONE'));
      let bill=(await call(`/api/checkouts?tableId=${visit.tableId}&expectedSessionId=${visit.sessionId}`)).data;
      await call('/api/checkouts',{body:{tableId:visit.tableId,expectedSessionId:visit.sessionId,action:'PAY',methodCode:'CASH',amount:bill.remaining,expectedBillVersion:bill.billVersion}});
      bill=(await call(`/api/checkouts?tableId=${visit.tableId}&expectedSessionId=${visit.sessionId}`)).data;
      await call('/api/checkouts',{body:{tableId:visit.tableId,expectedSessionId:visit.sessionId,action:'COMPLETE',expectedBillVersion:bill.billVersion}});
      assert.equal((await query('SELECT status FROM table_sessions WHERE session_id=?',[visit.sessionId]))[0].status,'CLOSED');
      assert.equal((await query('SELECT status FROM orders WHERE order_id=?',[saved.orderId]))[0].status,'COMPLETED');
      const next=(await call('/api/table-sessions',{body:{tableId:visit.tableId,personCount:1}})).data.sessionId;visits.push({tableId:visit.tableId,sessionId:next});assert.notEqual(next,visit.sessionId);
      const added=await order({sessionId:next},[item(pot)]);assert.ok((await tasksFor(added.orderId)).every(t=>t.sessionId===next&&t.status==='WAITING'));
      return {closedSession:visit.sessionId,newSession:next,oldOrder:saved.orderId,newOrder:added.orderId};
    });
  } finally {
    try {
      await query('START TRANSACTION');
      for(const visit of visits){
        const checkoutIds=await query('SELECT DISTINCT ci.checkout_id FROM checkout_items ci JOIN order_items oi USING(order_item_id) JOIN orders o USING(order_id) WHERE o.session_id=?',[visit.sessionId]);
        for(const {checkout_id:id}of checkoutIds){
          await query('DELETE FROM payment_other_details WHERE payment_id IN (SELECT payment_id FROM payments WHERE checkout_id=?)',[id]);
          await query('DELETE FROM payment_session_allocations WHERE payment_id IN (SELECT payment_id FROM payments WHERE checkout_id=?)',[id]);
          await query('DELETE FROM payments WHERE checkout_id=?',[id]);await query('DELETE FROM checkout_items WHERE checkout_id=?',[id]);await query('DELETE FROM checkouts WHERE checkout_id=?',[id]);
        }
        await query('DELETE FROM order_item_options WHERE order_item_id IN (SELECT order_item_id FROM order_items WHERE order_id IN (SELECT order_id FROM orders WHERE session_id=?))',[visit.sessionId]);
        await query('DELETE FROM order_item_cancellations WHERE order_item_id IN (SELECT order_item_id FROM order_items WHERE order_id IN (SELECT order_id FROM orders WHERE session_id=?))',[visit.sessionId]);
        await query('DELETE FROM promotion_events WHERE session_id=?',[visit.sessionId]);
        await query('DELETE FROM kds_tasks WHERE order_id IN (SELECT order_id FROM orders WHERE session_id=?)',[visit.sessionId]);
        await query('DELETE FROM order_items WHERE parent_order_item_id IS NOT NULL AND order_id IN (SELECT order_id FROM orders WHERE session_id=?)',[visit.sessionId]);
        await query('DELETE FROM order_items WHERE order_id IN (SELECT order_id FROM orders WHERE session_id=?)',[visit.sessionId]);
        await query('DELETE FROM orders WHERE session_id=?',[visit.sessionId]);await query('DELETE FROM kds_table_order WHERE session_id=?',[visit.sessionId]);
        await query('DELETE FROM table_sessions WHERE session_id=? AND table_id=?',[visit.sessionId,visit.tableId]);
      }
      for(const id of tables)await query('DELETE FROM dining_tables WHERE table_id=? AND table_no LIKE ?',[id,tag+'%']);
      for(const id of modifierIds){await query('DELETE FROM menu_modifier_groups WHERE modifier_group_id=?',[id]);await query('DELETE FROM modifier_options WHERE modifier_group_id=?',[id]);await query('DELETE FROM modifier_groups WHERE modifier_group_id=?',[id]);}
      if(componentParentId) await query('DELETE FROM menu_components WHERE parent_menu_id=?',[componentParentId]);
      if(openingFundId)await query('DELETE FROM cash_opening_funds WHERE cash_opening_fund_id=? AND total_amount=0',[openingFundId]);
      await query('DELETE FROM audit_logs WHERE staff_id=?',[staffId]);
      for(const key of ['kds_order_bundle_enabled','kds_order_bundle_minutes']){
        const saved=baselineSettings.find(s=>s.setting_key===key);
        if(saved)await query('UPDATE system_settings SET setting_value=?,updated_at=?,updated_by_staff_id=? WHERE setting_key=?',[saved.setting_value,saved.updated_at,saved.updated_by_staff_id,key]);
        else await query('DELETE FROM system_settings WHERE setting_key=?',[key]);
      }
      await query('COMMIT');console.log('PASS full E2E own fixture/settings cleanup');
    } catch(error){await query('ROLLBACK');console.error('E2E cleanup original error',error.message);throw error;}
  }
}
