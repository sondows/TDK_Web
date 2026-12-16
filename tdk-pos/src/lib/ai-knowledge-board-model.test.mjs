import test from "node:test";
import assert from "node:assert/strict";
import {filterKnowledgeBoard,parseBoardCategory,parseBoardEntry} from "./ai-knowledge-board-model.ts";
test("category and title or content search apply together",()=>{const rows=[{category:"음식",title:"김치찌개",content:"맛있게"},{category:"매장",title:"영업",content:"김치찌개 판매"}];assert.deepEqual(filterKnowledgeBoard(rows,"음식","김치"),[rows[0]]);assert.deepEqual(filterKnowledgeBoard(rows,"매장","김치"),[rows[1]]);assert.equal(filterKnowledgeBoard(rows,"음식","영업").length,0);});
test("new board entry does not require a menu or FAQ and validates input",()=>{assert.deepEqual(parseBoardEntry({category:"안내",title:"제목",content:"내용",enabled:false}),{category:"안내",title:"제목",content:"내용",enabled:false});assert.equal(parseBoardEntry({category:"안내",title:" ",content:"내용",enabled:true}),null);assert.equal(parseBoardCategory({name:" ",sortOrder:0}),null);});
