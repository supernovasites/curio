const reviewJson=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}});
const reviewFail=(status,message)=>{throw Object.assign(new Error(message),{status});};
const reviewHash=async value=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',typeof value==='string'?new TextEncoder().encode(value):value)),b=>b.toString(16).padStart(2,'0')).join('');
const reviewSchema=[
`CREATE TABLE IF NOT EXISTS guest_reviews (id TEXT PRIMARY KEY,request_key TEXT NOT NULL UNIQUE,fingerprint TEXT NOT NULL,name TEXT NOT NULL,display_name TEXT NOT NULL,email TEXT NOT NULL,phone TEXT NOT NULL,stay_month TEXT NOT NULL DEFAULT '',rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),score INTEGER NOT NULL CHECK(score BETWEEN 0 AND 10),score_provided INTEGER NOT NULL DEFAULT 1 CHECK(score_provided IN (0,1)),experience TEXT NOT NULL,improvement TEXT NOT NULL DEFAULT '',publication_consent INTEGER NOT NULL DEFAULT 0 CHECK(publication_consent IN (0,1)),consent_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','published','archived')),photo_mime TEXT,photo_payload TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,published_at TEXT,moderated_at TEXT,moderated_by TEXT REFERENCES users(id),moderation_note TEXT NOT NULL DEFAULT '',version INTEGER NOT NULL DEFAULT 1)`,
'CREATE INDEX IF NOT EXISTS guest_reviews_status ON guest_reviews(status,created_at DESC)',
'CREATE TABLE IF NOT EXISTS guest_review_limits (key TEXT PRIMARY KEY,attempts INTEGER NOT NULL,expires_at INTEGER NOT NULL)'];
async function ensureReviewSchema(db){const row=await db.prepare("SELECT COUNT(*) total FROM sqlite_master WHERE name IN ('guest_reviews','guest_reviews_status','guest_review_limits')").first();if(Number(row.total)!==3){await db.prepare(reviewSchema[0]).run();await db.batch(reviewSchema.slice(1).map(sql=>db.prepare(sql)));}const columns=await db.prepare('PRAGMA table_info(guest_reviews)').all();if(!columns.results.some(column=>column.name==='score_provided'))await db.prepare('ALTER TABLE guest_reviews ADD COLUMN score_provided INTEGER NOT NULL DEFAULT 1 CHECK(score_provided IN (0,1))').run();}
const reviewPublicFields='id,display_name,rating,CASE WHEN score_provided=1 THEN score ELSE NULL END score,experience,stay_month,created_at,(photo_payload IS NOT NULL) has_photo';
const reviewVisible="status='published' AND publication_consent=1";
function reviewPhotoType(bytes){const ascii=(start,n)=>String.fromCharCode(...bytes.subarray(start,start+n));if(bytes.length<12)return '';if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return 'image/jpeg';if(bytes[0]===137&&ascii(1,7)==='PNG\r\n\x1a\n')return 'image/png';if(ascii(0,4)==='RIFF'&&ascii(8,4)==='WEBP')return 'image/webp';return '';}
function reviewBase64(bytes){let value='';for(let i=0;i<bytes.length;i+=32768)value+=String.fromCharCode(...bytes.subarray(i,i+32768));return btoa(value);}
async function reviewSubmission(req,db){
 if(req.headers.get('Origin')!==new URL(req.url).origin)reviewFail(403,'Origem inválida.');
 if(!req.headers.get('Content-Type')?.includes('multipart/form-data'))reviewFail(415,'Envie o formulário de avaliação.');
 const max=850000;if(Number(req.headers.get('Content-Length'))>max)reviewFail(413,'A foto é muito grande. Escolha outra imagem.');
 let total=0,form;const bounded=req.body?.pipeThrough(new TransformStream({transform(chunk,controller){total+=chunk.length;if(total>max)controller.error(Error('Limit'));else controller.enqueue(chunk);}}));
 try{form=await new Response(bounded,{headers:{'Content-Type':req.headers.get('Content-Type')}}).formData();}catch{reviewFail(400,'Não foi possível ler o formulário. A foto deve ter até 600 KB após otimização.');}
 if(form.get('website'))return reviewJson({ok:true,status:'pending'},201);
 const field=(name,max,required=true)=>{const value=form.get(name);if(value===null&&!required)return '';if(typeof value!=='string'||(required&&!value.trim())||value.length>max)reviewFail(400,'Confira os campos da avaliação.');return value.trim();};
 const key=field('request_key',80);if(!/^[a-f0-9-]{36}$/i.test(key))reviewFail(400,'Recarregue o formulário e tente novamente.');
 const display=field('display_name',80,false)||'Hóspede',name=display,email='',phone='',month=field('stay_month',10,false),experience=field('experience',3000),improvement=field('improvement',3000,false);
 if(experience.length<10)reviewFail(400,'Conte sua experiência com pelo menos 10 caracteres.');
 if(month){const match=month.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);if(!match)reviewFail(400,'Informe uma data válida em DD/MM/AAAA.');const [,d,m,y]=match.map(Number),date=new Date(Date.UTC(y,m-1,d));if(y<1900||date.getUTCFullYear()!==y||date.getUTCMonth()!==m-1||date.getUTCDate()!==d)reviewFail(400,'Informe uma data válida em DD/MM/AAAA.');}
 const scoreText=field('score',2,false),scoreProvided=scoreText!=='';let score=scoreProvided?Number(scoreText):10;const rating=scoreProvided?Math.max(1,Math.ceil(score/2)):5;
 if(scoreProvided&&!/^(0|[1-9]|10)$/.test(scoreText))reviewFail(400,'Selecione uma nota de 0 a 10.');
 const publication=form.get('publication_consent')==='on'?1:0;
 let mime=null,payload=null,photoHash='';const files=form.getAll('photo');if(files.length>1)reviewFail(400,'Envie apenas uma foto.');const photo=files[0];
 if(photo&&typeof photo!=='string'&&photo.size){if(photo.size>600000)reviewFail(413,'A foto deve ter até 600 KB após otimização.');const bytes=new Uint8Array(await photo.arrayBuffer());mime=reviewPhotoType(bytes);if(!mime)reviewFail(400,'Use foto em JPG, PNG ou WebP.');payload=reviewBase64(bytes);photoHash=await reviewHash(bytes);}if(!payload)reviewFail(400,'Envie uma foto para concluir sua avaliação.');
 const fingerprint=await reviewHash(JSON.stringify({name,display,email,phone,month,rating,score,scoreProvided,experience,improvement,publication,photoHash}));
 const previous=await db.prepare('SELECT fingerprint FROM guest_reviews WHERE request_key=?').bind(key).first();if(previous){if(previous.fingerprint!==fingerprint)reviewFail(409,'Este envio já foi registrado com outros dados. Recarregue a página para uma nova avaliação.');return reviewJson({ok:true,status:'pending'},201);}
 const now=Date.now(),rateKey=await reviewHash('guest-review:'+ (req.headers.get('CF-Connecting-IP')||'local'));
 const rate=await db.prepare('SELECT attempts,expires_at FROM guest_review_limits WHERE key=?').bind(rateKey).first();if(rate&&rate.expires_at>now&&rate.attempts>=10)reviewFail(429,'Muitas avaliações neste período. Tente novamente mais tarde.');
 await db.batch([
 db.prepare('INSERT INTO guest_reviews(id,request_key,fingerprint,name,display_name,email,phone,stay_month,rating,score,score_provided,experience,improvement,publication_consent,photo_mime,photo_payload) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(request_key) DO NOTHING').bind(crypto.randomUUID(),key,fingerprint,name,display,email,phone,month,rating,score,scoreProvided?1:0,experience,improvement,publication,mime,payload),
 db.prepare('INSERT INTO guest_review_limits(key,attempts,expires_at) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN expires_at<? THEN 1 ELSE attempts+1 END,expires_at=CASE WHEN expires_at<? THEN ? ELSE expires_at END').bind(rateKey,now+3600000,now,now,now+3600000)
 ]);
 const saved=await db.prepare('SELECT fingerprint FROM guest_reviews WHERE request_key=?').bind(key).first();if(saved?.fingerprint!==fingerprint)reviewFail(409,'Este envio já foi registrado com outros dados.');return reviewJson({ok:true,status:'pending'},201);
}
export async function reviewRoutes(req,env,user=null){
 if(!env.DB)reviewFail(503,'Avaliações temporariamente indisponíveis.');
 const db=env.DB,path=new URL(req.url).pathname,admin=path.startsWith('/api/campanhas/');
 if(admin&&user?.role!=='admin')reviewFail(403,'Somente administradores podem gerenciar avaliações.');
 await ensureReviewSchema(db);
 const photoMatch=path.match(/^\/api\/(?:campanhas\/reviews|avaliacoes)\/([a-f0-9-]{36})\/foto$/i);
 if(photoMatch&&['GET','HEAD'].includes(req.method)){const row=await db.prepare('SELECT photo_mime,photo_payload FROM guest_reviews WHERE id=? AND photo_payload IS NOT NULL'+(admin?'':' AND '+reviewVisible)).bind(photoMatch[1]).first();if(!row)reviewFail(404,'Foto não encontrada.');return new Response(req.method==='HEAD'?null:Uint8Array.from(atob(row.photo_payload),c=>c.charCodeAt(0)),{headers:{'Content-Type':row.photo_mime,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});}
 if(!admin){
 if(path==='/api/avaliacoes'&&req.method==='POST')return reviewSubmission(req,db);
 if(req.method!=='GET')reviewFail(405,'Método não permitido.');
 if(path==='/api/avaliacoes'){const [rows,summary]=await Promise.all([db.prepare('SELECT '+reviewPublicFields+' FROM guest_reviews WHERE '+reviewVisible+' ORDER BY published_at DESC,id LIMIT 24').all(),db.prepare('SELECT COUNT(*) total,AVG(CASE WHEN score_provided=1 THEN score END) average FROM guest_reviews WHERE '+reviewVisible).first()]);return reviewJson({rows:rows.results,total:summary.total,average:summary.average});}
 const match=path.match(/^\/api\/avaliacoes\/([a-f0-9-]{36})$/i);if(match){const row=await db.prepare('SELECT '+reviewPublicFields+' FROM guest_reviews WHERE id=? AND '+reviewVisible).bind(match[1]).first();if(!row)reviewFail(404,'Avaliação não encontrada.');return reviewJson(row);}reviewFail(404,'Recurso não encontrado.');
 }
 if(path==='/api/campanhas/reviews'&&req.method==='GET'){
 const url=new URL(req.url),status=url.searchParams.get('status')||'pending',q=(url.searchParams.get('q')||'').trim().slice(0,100);if(!['pending','published','archived','all'].includes(status))reviewFail(400,'Filtro inválido.');
 const where=[],args=[];if(status!=='all'){where.push('status=?');args.push(status);}if(q){where.push('(name LIKE ? OR display_name LIKE ? OR email LIKE ?)');args.push(...Array(3).fill('%'+q+'%'));}const from=' FROM guest_reviews'+(where.length?' WHERE '+where.join(' AND '):'');const total=(await db.prepare('SELECT COUNT(*) total'+from).bind(...args).first()).total,pages=Math.max(1,Math.ceil(total/10)),page=Math.min(pages,Math.max(1,parseInt(url.searchParams.get('page'))||1));
 const rows=await db.prepare('SELECT id,name,display_name,email,phone,stay_month,rating,CASE WHEN score_provided=1 THEN score ELSE NULL END score,experience,improvement,publication_consent,status,created_at,published_at,moderation_note,version,(photo_payload IS NOT NULL) has_photo'+from+' ORDER BY created_at DESC,id LIMIT 10 OFFSET ?').bind(...args,(page-1)*10).all();
 const summary=await db.prepare("SELECT COUNT(*) total,SUM(status='pending') pending,SUM(status='published') published,SUM(status='archived') archived,AVG(rating) rating_average,SUM(score_provided=1) scored_count,AVG(CASE WHEN score_provided=1 THEN score END) score_average,CASE WHEN SUM(score_provided=1)>0 THEN 100.0*(SUM(CASE WHEN score_provided=1 AND score>=9 THEN 1 ELSE 0 END)-SUM(CASE WHEN score_provided=1 AND score<=6 THEN 1 ELSE 0 END))/SUM(score_provided=1) ELSE NULL END nps FROM guest_reviews").first();return reviewJson({rows:rows.results,total,page,pages,summary});
 }
 const edit=path.match(/^\/api\/campanhas\/reviews\/([a-f0-9-]{36})$/i);
 if(edit&&req.method==='PATCH'){
 if(req.headers.get('Origin')!==new URL(req.url).origin)reviewFail(403,'Origem inválida.');if(!req.headers.get('Content-Type')?.includes('application/json'))reviewFail(415,'Envie JSON.');const text=await req.text();if(text.length>4000)reviewFail(413,'Dados muito grandes.');let data;try{data=JSON.parse(text);}catch{reviewFail(400,'Dados inválidos.');}if(!data||!['pending','published','archived'].includes(data.status)||!Number.isInteger(data.version)||data.version<1||typeof(data.note??'')!=='string'||(data.note||'').length>2000)reviewFail(400,'Confira a situação e a observação.');
 const row=await db.prepare('SELECT publication_consent,version FROM guest_reviews WHERE id=?').bind(edit[1]).first();if(!row)reviewFail(404,'Avaliação não encontrada.');if(data.status==='published'&&!row.publication_consent)reviewFail(400,'O hóspede não autorizou a publicação desta avaliação.');
 const results=await db.batch([db.prepare("UPDATE guest_reviews SET status=?,moderation_note=?,moderated_by=?,moderated_at=CURRENT_TIMESTAMP,published_at=CASE WHEN ?='published' THEN CURRENT_TIMESTAMP ELSE NULL END,version=version+1 WHERE id=? AND version=?").bind(data.status,(data.note||'').trim(),user.id,data.status,edit[1],data.version),db.prepare('INSERT INTO audit(user_id,action,entity_id) SELECT ?,?,? WHERE changes()=1').bind(user.id,'avaliacao_'+data.status,edit[1])]);if(Number(results[0]?.meta?.changes??results[0]?.changes)!==1)reviewFail(409,'Outra pessoa atualizou esta avaliação. Atualize a lista.');return reviewJson({ok:true});
 }
 reviewFail(404,'Recurso não encontrado.');
}
