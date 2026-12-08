import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';

export async function verifyOrderRaces({base,api,menu,fixture,query,login,firstCookie,otherCookie,trackOrder}) {
  const pos=await login('POS');
  const guard=await menu('경합 보호 독립메뉴','SOLO',0),pot=await menu('실제주문 경합 찌개','POT',0,1,1);
  const settings=(await api('/api/kitchen')).data.cookingSettings;
  const results=[];
  const send=async(path,body,cookie=pos)=>{
    const response=await fetch(new URL(path,base),{method:'POST',headers:{cookie,'content-type':'application/json',origin:base.origin},body:JSON.stringify(body)});
    return {status:response.status,data:await response.json()};
  };
  const order=async visit=>{
    const saved=await send(`/api/table-sessions/${visit.sessionId}/orders`,{requestId:randomUUID(),items:[{menuId:pot.id,qty:1}]});
    assert.equal(saved.status,200,JSON.stringify(saved.data));trackOrder(saved.data.orderId);
    const tasks=(await api('/api/kitchen')).data.tasks.filter(t=>t.orderId===saved.data.orderId);
    assert.equal(tasks.length,1);return tasks[0];
  };
  for(const id of ['CON-POS-START','CON-POS-COMPLETE','CON-ADD-COMPLETE','CON-TIME-COMPLETE']){
    const record={id,status:'IN_PROGRESS'};results.push(record);
    try{
      const visit=await fixture([guard]);let task=await order(visit);
      const itemId=task.items.find(i=>i.kind!=='COMPONENT').itemId;
      const snapshot=(action,extra={})=>({action,expectedStatus:task.status,expectedChangedAtMs:task.changedAtMs,...extra});
      if(id!=='CON-POS-START'){
        assert.equal((await send(`/api/kitchen/tasks/${task.taskId}`,snapshot('STATUS'),firstCookie)).status,200);
        task=(await api('/api/kitchen')).data.tasks.find(t=>t.taskId===task.taskId);
      }
      const complete=()=>send(`/api/kitchen/tasks/${task.taskId}`,snapshot('REQUEST_COMPLETION',{potStatusCompletion:true,completionInputButton:'STATUS'}),firstCookie);
      const cancel=()=>send('/api/order-items/cancellations/batch',{currentSessionId:visit.sessionId,reason:'고객 요청',cancellations:[{orderItemId:itemId,qty:1}]});
      let responses;
      if(id==='CON-POS-START')responses=await Promise.all([send(`/api/kitchen/tasks/${task.taskId}`,snapshot('STATUS'),firstCookie),cancel()]);
      if(id==='CON-POS-COMPLETE')responses=await Promise.all([complete(),cancel()]);
      if(id==='CON-ADD-COMPLETE')responses=await Promise.all([complete(),order(visit).then(t=>({status:200,data:{taskId:t.taskId}}))]);
      if(id==='CON-TIME-COMPLETE')responses=await Promise.all([complete(),send(`/api/kitchen/tasks/${task.taskId}`,snapshot('SET_BOIL_TIME',{
        postCookTimerMinutes:settings.boilTimeOptions[0],boilTasks:[{taskId:task.taskId,changedAtMs:task.changedAtMs,boilTimeMinutes:task.boilTimeMinutes??null}],
      }),otherCookie)]);
      assert.ok(responses.every(r=>[200,409].includes(r.status)),JSON.stringify(responses));
      const final=(await api('/api/kitchen')).data.tasks.find(t=>t.taskId===task.taskId);
      assert.ok(final);
      if(id.startsWith('CON-POS')){
        assert.equal(responses[1].status,200);assert.equal(final.cancelled,true);
        assert.notEqual((await query('SELECT status FROM kds_tasks WHERE task_id=?',[task.taskId]))[0].status,'DONE');
      }
      if(id==='CON-ADD-COMPLETE'){
        assert.equal(responses[0].status,200);
        const added=(await api('/api/kitchen')).data.tasks.find(t=>t.taskId===responses[1].data.taskId);
        assert.equal(added.status,'WAITING');assert.equal(added.completionRequestedAtMs,null);
      }
      record.status='PASS';record.evidence={taskId:task.taskId,orderId:task.orderId,sessionId:visit.sessionId,http:responses.map(r=>r.status),final:{status:final.status,cancelled:final.cancelled,completionRequestedAtMs:final.completionRequestedAtMs}};
      console.log('PASS',id,JSON.stringify(record.evidence));
    }catch(error){record.status='FAIL';record.error=error.message;throw error;}
    finally{await writeFile('.codex-backups/tdkon-order-races-results.json',JSON.stringify(results,null,2));}
  }
}
