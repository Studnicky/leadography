const fs = require('fs');
const fp = 'src/ontology.ts';
let content = fs.readFileSync(fp, 'utf8');

// restore the Schema in JsonTology.create
content = content.replace(/CampaignEntity\.Codec/g, "CampaignEntity.Schema");
content = content.replace(/ClickEntity\.Codec/g, "ClickEntity.Schema");
content = content.replace(/LeadEntity\.Codec/g, "LeadEntity.Schema");
content = content.replace(/PostbackEntity\.Codec/g, "PostbackEntity.Schema");
content = content.replace(/SpendEntity\.Codec/g, "SpendEntity.Schema");

// It was exported as `export const LeadographyOntology = JsonTology.create(...)`
// We need to change it to chain `.addTransform`
content = content.replace(/export const LeadographyOntology = JsonTology\.create\(\{(.*?)\}\);/s, `
export const LeadographyOntology = JsonTology.create({$1})
  .addTransform(CampaignEntity.Schema, {
    decode: (raw: CampaignEntity.UnbrandedType) => raw as any,
    encode: (canonical) => canonical as any
  })
  .addTransform(ClickEntity.Schema, {
    decode: (raw: ClickEntity.UnbrandedType) => raw as any,
    encode: (canonical) => canonical as any
  })
  .addTransform(LeadEntity.Schema, {
    decode: (raw: LeadEntity.UnbrandedType) => raw as any,
    encode: (canonical) => canonical as any
  })
  .addTransform(PostbackEntity.Schema, {
    decode: (raw: PostbackEntity.UnbrandedType) => raw as any,
    encode: (canonical) => canonical as any
  })
  .addTransform(SpendEntity.Schema, {
    decode: (raw: SpendEntity.UnbrandedType) => raw as any,
    encode: (canonical) => canonical as any
  });
`);
fs.writeFileSync(fp, content);
