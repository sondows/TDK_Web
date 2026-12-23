import { getCurrentAdminStaff } from "@/lib/admin-auth";
import { hasVerifiedExternalHttpsIngress, hasVerifiedLocalDevelopmentIngress } from "@/lib/host-access";
import { isSameOriginRequest } from "@/lib/kds-device";
import { KnowledgeConflict, KnowledgeNotFound, KnowledgeValidationError } from "@/lib/ai-knowledge";
import { deleteBoardEntry, listKnowledgeBoard, saveBoardCategory, saveBoardEntry } from "@/lib/ai-knowledge-board";
import { isKnowledgePurpose } from "@/lib/ai-knowledge-board-model";

export const dynamic="force-dynamic";
const headers={"Cache-Control":"no-store"};
function failure(error:unknown) {
  const status=error instanceof KnowledgeConflict?409:error instanceof KnowledgeNotFound?404:error instanceof KnowledgeValidationError?400:503;
  return Response.json({success:false,message:status===503?"안내 정보를 안전하게 처리하지 못했습니다. DB 준비 상태를 확인해 주세요.":(error as Error).message},{status,headers});
}
export async function GET(request: Request) {
  try {
    if (!await getCurrentAdminStaff()) return Response.json({success:false},{status:401,headers});
    const purpose = new URL(request.url).searchParams.get("purpose") ?? "STORE_INFO";
    if (!isKnowledgePurpose(purpose)) throw new KnowledgeValidationError("안내 정보의 용도를 확인해 주세요.");
    return Response.json({success:true,...await listKnowledgeBoard(purpose)},{headers});
  } catch(error) { return failure(error); }
}
export async function POST(request:Request) {
  try {
    const staff=await getCurrentAdminStaff();if(!staff)return Response.json({success:false},{status:401,headers});
    const protocol=new URL(request.headers.get("origin")??"").protocol;
    if(!isSameOriginRequest(request) || !((protocol==="https:"&&hasVerifiedExternalHttpsIngress(request.headers))||(protocol==="http:"&&hasVerifiedLocalDevelopmentIngress(request.headers))))return Response.json({success:false},{status:403,headers});
    const body=await request.json();
    const purpose = body?.purpose === undefined ? "STORE_INFO" : body.purpose;
    if (!isKnowledgePurpose(purpose)) throw new KnowledgeValidationError("안내 정보의 용도를 확인해 주세요.");
    if(body?.action==="entry")return Response.json({success:true,...await saveBoardEntry(body.value,body.id,body.revision,staff.staffId,purpose)},{headers});
    if (body?.action === "delete") {
      await deleteBoardEntry(body.id, body.revision, staff.staffId, purpose);
      return Response.json({success:true},{headers});
    }
    if(body?.action==="category" && purpose==="STORE_INFO")return Response.json({success:true,...await saveBoardCategory(body.value,body.id,body.revision,staff.staffId)},{headers});
    throw new KnowledgeValidationError("입력값을 확인해 주세요.");
  }catch(error){return failure(error);}
}
