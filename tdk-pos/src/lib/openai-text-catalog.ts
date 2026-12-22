export const OPENAI_TEXT_CATALOG_URL = "https://developers.openai.com/api/docs/models/all.md";
export type OpenAiTextModel = { modelId:string; name:string };

/** The official catalog explicitly separates general models from specialized and deprecated groups. */
export function parseOpenAiTextCatalog(markdown:string):OpenAiTextModel[] {
  if (typeof markdown !== "string" || markdown.length > 1_000_000) throw new Error("MODEL_DOCUMENT_INVALID");
  const output=new Map<string,OpenAiTextModel>();
  let section=""; const seen=new Set<string>();
  for (const line of markdown.split(/\r?\n/)) {
    const heading=/^##\s+(.+?)\s*$/.exec(line);
    if (heading) { section=heading[1]; if (section === "Flagship models" || section === "More models") seen.add(section); continue; }
    if (section !== "Flagship models" && section !== "More models") continue;
    const match=/^- \[([^\]]+)\]\(\/api\/docs\/models\/(gpt-[a-z0-9.-]+)\.md\):\s*(.*)$/i.exec(line);
    if (!match || !/^gpt-\d/i.test(match[2]) || /deprecated|shut down|embedding|moderation|audio|voice|speech|image|cyber|realtime|transcri|codex|research|preview|snapshot/i.test(`${match[2]} ${match[3]}`) || /-\d{4}-\d{2}-\d{2}$/.test(match[2])) continue;
    output.set(match[2],{modelId:match[2],name:match[1]});
  }
  if (seen.size !== 2 || !output.size) throw new Error("MODEL_CATALOG_INVALID");
  return [...output.values()];
}
