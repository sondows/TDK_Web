import { readFile, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const load=async name=>JSON.parse(await readFile('.codex-backups/'+name,'utf8'));
const core=await load('tdkon-order-kds-e2e-results.json');
const regressions=await load('tdkon-e2e-regression-results.json');
const races=await load('tdkon-order-races-results.json');
const component=await load('tdkon-e2e-component-results.json');
assert.equal(component.length,1);assert.equal(component[0].status,'PASS');assert.equal(component[0].evidence.addonStatus,'DONE');
assert.equal(core.length,24);assert.ok(core.every(r=>r.status==='PASS'));
assert.equal(regressions.length,9);assert.ok(regressions.every(r=>r.status==='PASS'));
assert.equal(races.length,4);assert.ok(races.every(r=>r.status==='PASS'));
const titles={
  'REG-POT':'KDS POT/ADDON·시간 저장·두 장치·빠른 클릭/장애 Chrome 및 DB',
  'REG-TABLE':'테이블 시작·완료·취소·경합·POS/HOS/QR 조회',
  'REG-BUNDLE':'묶음 ON/OFF/이상값·설정 전환·기존 task 불변 Chrome',
  'REG-COMPLETE':'3초 완료 대기·취소 및 경과시간 OFF/ON·주방/매장/재탐색',
  'REG-TOFU':'같은 주문·다른 주문·첨가/대표·좁은 화면·긴 메뉴명 Chrome',
  'REG-CON':'두 KDS 실제 동시 시작/완료·교차·두 Chrome 수렴·요청 시간',
  'REG-TABS':'1/5/9 테이블 중복 제거·닫힌 회차 제외·집계/실제 카드 일치',
  'REG-UI':'party 순서 교대·행 테두리/간격/클릭 영역·상태·새로고침 Chrome(메모리 API)',
  'QR-E2E':'QR 고객 화면→HOS 승인 API→주문→KDS DONE·QR 회차 분리',
};
const rows=[...core.map(r=>({...r,purpose:r.id==='ADD-001'?'조리중 추가 주문의 기존 task 불변':r.purpose})),
  ...regressions.map(r=>({...r,purpose:titles[r.id],evidence:{command:r.command,durationMs:r.durationMs,artifact:'tdkon-e2e-'+r.id+'.log'}})),
  ...races.map(r=>({...r,purpose:r.id}))];
rows.push({...component[0],id:'COMP-001',purpose:'COMPONENT ADDON 독립 메뉴 Chrome 클릭→DONE·POT COOKING 보존'});
rows.push({id:'ADM-001',purpose:'ADM 실제 메뉴 생성/수정 화면·simple-cook·legacy group 보존',status:'PASS',evidence:{command:'node tests/kds-admin-menu-group.integration.mjs'}});
rows.push({id:'DB-001',purpose:'fixture 정리 후 15개 데이터 영역 hash·설정 정확한 보존',status:'PASS'});
rows.push({id:'QA-001',purpose:'KDS 218/0/0/6·주문/QR 단위·타입·린트·공백·빌드',status:'PASS'});
for(const [id,purpose]of [
  ['NR-001','실제 간헐 HTTP 500 첫 실패→2~3초 뒤 재클릭 원본 예외 비교(미재현)'],
  ['NR-002','실제 DB deadlock/연결 풀 고갈/서버 중단 장애 주입'],
  ['NR-003','실제 TCP 연결의 요청 본문 전송 도중 절단·부분 수신'],
  ['NR-004','8개 상태 시점×5개 추가 주문 유형의 모든 조합(실행 대표 조합 외)'],
  ['NR-005','실제 주문 API에서 정확한 ms 단위 묶음 시간 창 양쪽 경계(순수 경계는 검사)'],
  ['NR-006','실제 poll 순서 지연으로 완료 이력과 신규 주문이 교차하는 전체 경우'],
  ['NR-007','과거 legacy 복합 task/혼합 상태 JSON의 실제 DB 전수 조합'],
  ['NR-008','진행 중 인증 만료와 재로그인·재접속의 전체 흐름'],
  ['NR-009','매운맛 옵션 변경·무료 COMPONENT 제공량 변경 UI의 상태별 전수 조합'],
])rows.push({id,purpose,status:'NOT RUN'});
rows.push({id:'DEV-001',purpose:'실기기 터치/연속 터치/오터치',status:'BLOCKED'});
rows.push({id:'DEV-002',purpose:'실제 KDS 설치 화면과 현장 기기 검증',status:'BLOCKED'});
rows.push({id:'NA-001',purpose:'별도 BOILING/FINAL_DONE DB enum 전환(현재 파생 상태 정책)',status:'NOT APPLICABLE'});
const counts=Object.fromEntries(['PASS','FAIL','BLOCKED','NOT RUN','NOT IMPLEMENTED','NOT APPLICABLE'].map(s=>[s,rows.filter(r=>r.status===s).length]));
const clean=value=>String(value??'').replaceAll('|','\\|').replaceAll('\n',' ');
const table=['| ID | 목적/실행 범위 | 결과 | 주문·task·HTTP 등 증거 |','|---|---|---|---|',...rows.map(r=>`| ${r.id} | ${clean(r.purpose)} | ${r.status} | ${clean(r.evidence?JSON.stringify(r.evidence):'상세 본문 및 제한 참조')} |`)].join('\n');
const header=`총 ${rows.length}개 추적 시나리오: **${Object.entries(counts).map(([s,n])=>s+' '+n).join(' / ')}**.\n\n`;
const path='checkpoints/20261205-tdkon-order-to-kds-full-e2e-validation.md';
let report=await readFile(path,'utf8');
const begin=report.indexOf('## 5. 시나리오 추적표 및 집계'),end=report.indexOf('## 6. 주요 증거와 실행 방법');
assert.ok(begin>=0&&end>begin);
report=report.slice(0,begin)+'## 5. 시나리오 추적표 및 집계\n\n'+header+table+'\n\n'+report.slice(end);
await writeFile(path,report.trimEnd()+'\n');
await writeFile('.codex-backups/tdkon-e2e-final-matrix.json',JSON.stringify({total:rows.length,counts,scenarios:rows},null,2));
console.log(JSON.stringify({total:rows.length,counts}));
