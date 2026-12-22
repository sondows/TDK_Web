import test from "node:test";
import assert from "node:assert/strict";
import {parseOpenAiTextCatalog} from "./openai-text-catalog.ts";
test("includes general official catalog entries while excluding specialized and deprecated groups",()=>{
  const data=`## Flagship models\n- [Luna](/api/docs/models/gpt-6-luna.md): Efficient text model\n## Image\n- [Image](/api/docs/models/gpt-image-1.md): Image\n## More models\n- [Older](/api/docs/models/gpt-5.6-luna.md): General model\n- [Moderation](/api/docs/models/omni-moderation.md): moderation\n- [Snapshot](/api/docs/models/gpt-6-luna-2026-01-01.md): snapshot\n## Deprecated models\n- [Old](/api/docs/models/gpt-4o.md): Deprecated`;
  assert.deepEqual(parseOpenAiTextCatalog(data),[{modelId:"gpt-6-luna",name:"Luna"},{modelId:"gpt-5.6-luna",name:"Older"}]);
  assert.throws(()=>parseOpenAiTextCatalog("## Flagship models\n"),/MODEL_CATALOG_INVALID/);
});
