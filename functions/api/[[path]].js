import LOG_SEED from "../_lib/seed-logistics.js";
import GIVING_SEED from "../_lib/seed-giving.js";
import HIST from "../_lib/seed-history.js";
import HIST25 from "../_lib/seed-history-2025.js";
// MTA Nation POS — API (Cloudflare Pages Functions + D1, binding "DB")
// Rotas em /api/*. Ver docs/POS.md.

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, pin_hash TEXT NOT NULL UNIQUE, role TEXT NOT NULL DEFAULT 'seller', commission REAL NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1, created TEXT)`,
  `CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id INTEGER NOT NULL, expires INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS login_fail(ip TEXT, ts INTEGER)`,
  `CREATE TABLE IF NOT EXISTS stock(product_id TEXT NOT NULL, cor TEXT NOT NULL, size TEXT NOT NULL, qty INTEGER, PRIMARY KEY(product_id,cor,size))`,
  `CREATE TABLE IF NOT EXISTS sales(id INTEGER PRIMARY KEY AUTOINCREMENT, day TEXT NOT NULL, ts INTEGER NOT NULL, user_id INTEGER NOT NULL, channel TEXT, payment TEXT, delivery INTEGER NOT NULL DEFAULT 0, subtotal INTEGER NOT NULL DEFAULT 0, customer TEXT, phone TEXT, notes TEXT, void INTEGER NOT NULL DEFAULT 0, void_by INTEGER, void_reason TEXT)`,
  `CREATE INDEX IF NOT EXISTS sales_day ON sales(day)`,
  `CREATE TABLE IF NOT EXISTS sale_items(id INTEGER PRIMARY KEY AUTOINCREMENT, sale_id INTEGER NOT NULL, product_id TEXT NOT NULL, name TEXT, cor TEXT, size TEXT, qty INTEGER NOT NULL, unit_price INTEGER NOT NULL, list_price INTEGER)`,
  `CREATE INDEX IF NOT EXISTS items_sale ON sale_items(sale_id)`,
  `CREATE TABLE IF NOT EXISTS expenses(id INTEGER PRIMARY KEY AUTOINCREMENT, day TEXT NOT NULL, type TEXT, amount INTEGER NOT NULL, notes TEXT, user_id INTEGER, ts INTEGER)`,
  `CREATE TABLE IF NOT EXISTS stock_log(id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER, user_id INTEGER, product_id TEXT, cor TEXT, size TEXT, before INTEGER, after INTEGER, reason TEXT)`,
  `CREATE TABLE IF NOT EXISTS settings(k TEXT PRIMARY KEY, v TEXT)`,
  `CREATE TABLE IF NOT EXISTS customers(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, phone TEXT UNIQUE, birthday TEXT, ring_size TEXT, wrist_size TEXT, instagram TEXT, source TEXT, notes TEXT, created TEXT, updated INTEGER)`,
  `CREATE TABLE IF NOT EXISTS campaigns(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, type TEXT, start TEXT, end TEXT, cost INTEGER NOT NULL DEFAULT 0, message TEXT, notes TEXT, active INTEGER NOT NULL DEFAULT 1, created TEXT)`,
  `CREATE TABLE IF NOT EXISTS campaign_sends(campaign_id INTEGER NOT NULL, customer_id INTEGER NOT NULL, ts INTEGER, user_id INTEGER, PRIMARY KEY(campaign_id,customer_id))`,
  `CREATE TABLE IF NOT EXISTS giving(id INTEGER PRIMARY KEY AUTOINCREMENT, day TEXT NOT NULL, description TEXT, category TEXT, amount INTEGER NOT NULL, method TEXT, paid_by TEXT, notes TEXT, recurring INTEGER NOT NULL DEFAULT 0, has_receipt INTEGER NOT NULL DEFAULT 0, user_id INTEGER, ts INTEGER)`,
  `CREATE INDEX IF NOT EXISTS giving_day ON giving(day)`,
  `CREATE TABLE IF NOT EXISTS receipts(giving_id INTEGER PRIMARY KEY, data TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS logistics(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, order_day TEXT, arrival_day TEXT, status TEXT, via TEXT, usd REAL, mzn INTEGER, pickup INTEGER, supplier TEXT, brand TEXT, tracking TEXT, notes TEXT, has_file INTEGER NOT NULL DEFAULT 0, user_id INTEGER, ts INTEGER)`,
  `CREATE TABLE IF NOT EXISTS logistics_files(log_id INTEGER PRIMARY KEY, data TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS product_costs(product_id TEXT PRIMARY KEY, unit REAL NOT NULL, cur TEXT NOT NULL DEFAULT 'USD', log_id INTEGER, notes TEXT, ts INTEGER, user_id INTEGER)`,
  `CREATE TABLE IF NOT EXISTS cost_parts(sku TEXT PRIMARY KEY, name TEXT NOT NULL, cat TEXT, supplier TEXT, link TEXT, unit REAL, cur TEXT NOT NULL DEFAULT 'CNY', weight REAL, weight_est INTEGER NOT NULL DEFAULT 0, pack REAL, other REAL, notes TEXT, ts INTEGER)`,
  `CREATE TABLE IF NOT EXISTS product_pack(product_id TEXT NOT NULL, cor TEXT NOT NULL, pack REAL NOT NULL, PRIMARY KEY(product_id,cor))`,
  `CREATE TABLE IF NOT EXISTS cost_history(id INTEGER PRIMARY KEY AUTOINCREMENT, sku TEXT NOT NULL, day TEXT NOT NULL, kind TEXT NOT NULL, unit REAL NOT NULL, cur TEXT NOT NULL, log_id INTEGER, supplier TEXT, moq INTEGER, notes TEXT, ts INTEGER, user_id INTEGER)`,
  `CREATE TABLE IF NOT EXISTS cost_sets(code TEXT PRIMARY KEY, name TEXT NOT NULL, price REAL, notes TEXT, ts INTEGER)`,
  `CREATE TABLE IF NOT EXISTS product_recipe(product_id TEXT NOT NULL, cor TEXT NOT NULL, sku TEXT NOT NULL, qty REAL NOT NULL DEFAULT 1, PRIMARY KEY(product_id,cor,sku))`,
  `CREATE TABLE IF NOT EXISTS logistics_invoices(log_id INTEGER PRIMARY KEY, data TEXT NOT NULL, name TEXT)`,
  `CREATE TABLE IF NOT EXISTS devices(token TEXT PRIMARY KEY, name TEXT, active INTEGER NOT NULL DEFAULT 1, created INTEGER, user_id INTEGER)`,
  `CREATE TABLE IF NOT EXISTS schedules(user_id INTEGER NOT NULL, dow INTEGER NOT NULL, start TEXT, end TEXT, PRIMARY KEY(user_id,dow))`,
  `CREATE TABLE IF NOT EXISTS shifts(id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, day TEXT NOT NULL, in_ts INTEGER, out_ts INTEGER, edited_by INTEGER, note TEXT)`,
  `CREATE INDEX IF NOT EXISTS shifts_day ON shifts(day)`,
  `CREATE TABLE IF NOT EXISTS reviews(id INTEGER PRIMARY KEY AUTOINCREMENT, product_id TEXT, name TEXT, city TEXT, rating INTEGER NOT NULL, text TEXT, source TEXT, status TEXT NOT NULL DEFAULT 'pending', featured INTEGER NOT NULL DEFAULT 0, sale_id INTEGER, day TEXT, created INTEGER, ip TEXT, by_user INTEGER)`,
  `CREATE INDEX IF NOT EXISTS reviews_prod ON reviews(product_id,status)`,
  `CREATE TABLE IF NOT EXISTS review_photos(review_id INTEGER PRIMARY KEY, data TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS product_photos(product_id TEXT PRIMARY KEY, data TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS reservations(id INTEGER PRIMARY KEY AUTOINCREMENT, day TEXT, ts INTEGER, customer TEXT, phone TEXT, customer_id INTEGER, items TEXT, total INTEGER NOT NULL, prepaid INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'Aberta', user_id INTEGER, notes TEXT, closed_ts INTEGER)`,
  `CREATE TABLE IF NOT EXISTS day_close(day TEXT PRIMARY KEY, ts INTEGER, user_id INTEGER, expected INTEGER, counted INTEGER, diff INTEGER, breakdown TEXT, notes TEXT, sales_n INTEGER, sales_total INTEGER)`,
  `CREATE TABLE IF NOT EXISTS deliveries(id INTEGER PRIMARY KEY AUTOINCREMENT, day TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'Entrega', sale_id INTEGER, customer TEXT, phone TEXT, address TEXT, lat REAL, lng REAL, km REAL, km_total REAL, fee INTEGER, status TEXT NOT NULL DEFAULT 'Pendente', delivered_at INTEGER, notes TEXT, user_id INTEGER, ts INTEGER)`,
  `CREATE INDEX IF NOT EXISTS deliveries_day ON deliveries(day)`,
  `CREATE TABLE IF NOT EXISTS cash_moves(id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, day TEXT, type TEXT NOT NULL, amount INTEGER NOT NULL, counted INTEGER, expected INTEGER, user_id INTEGER, notes TEXT)`,
];
let ready = false;
const ALTERS = [`ALTER TABLE logistics ADD COLUMN parent_id INTEGER`, `ALTER TABLE logistics ADD COLUMN has_invoice INTEGER NOT NULL DEFAULT 0`, `ALTER TABLE expenses ADD COLUMN paid_cash INTEGER NOT NULL DEFAULT 1`, `ALTER TABLE sales ADD COLUMN customer_id INTEGER`, `ALTER TABLE sales ADD COLUMN campaign_id INTEGER`, `ALTER TABLE sales ADD COLUMN source TEXT`, `ALTER TABLE logistics ADD COLUMN pay_method TEXT`, `ALTER TABLE logistics ADD COLUMN pickup_method TEXT`, `ALTER TABLE giving ADD COLUMN status TEXT NOT NULL DEFAULT 'Pago'`, `ALTER TABLE users ADD COLUMN ot_rate INTEGER NOT NULL DEFAULT 0`, `ALTER TABLE sales ADD COLUMN discount INTEGER NOT NULL DEFAULT 0`, `ALTER TABLE sales ADD COLUMN review_token TEXT`, `ALTER TABLE reviews ADD COLUMN has_photo INTEGER NOT NULL DEFAULT 0`, `ALTER TABLE reviews ADD COLUMN products TEXT`, `ALTER TABLE reviews ADD COLUMN photo_of INTEGER`, `ALTER TABLE sales ADD COLUMN imported INTEGER NOT NULL DEFAULT 0`, `ALTER TABLE sales ADD COLUMN receipt INTEGER`, `ALTER TABLE logistics ADD COLUMN zar REAL`, `ALTER TABLE logistics ADD COLUMN supplier_url TEXT`, `ALTER TABLE sales ADD COLUMN reservation_id INTEGER`];
// Arranque a frio: 1 leitura do catálogo em vez de ~21 consultas seguidas ao D1.
// Só cria tabelas/índices/colunas que faltam; numa base já migrada não escreve nada.
async function init(db) {
  if (ready) return;
  const have = {};
  try { const { results } = await db.prepare(`SELECT name, sql FROM sqlite_master WHERE type IN ('table','index')`).all(); for (const r of results) have[r.name] = r.sql || ""; } catch (e) {}
  const missing = SCHEMA.filter(q => { const m = q.match(/IF NOT EXISTS (\w+)/); return !m || !(m[1] in have); });
  if (missing.length) await db.batch(missing.map(q => db.prepare(q)));
  for (const q of ALTERS) {
    const [, t, col] = q.match(/ALTER TABLE (\w+) ADD COLUMN (\w+)/);
    if (have[t] && new RegExp(`\\b${col}\\b`).test(have[t])) continue;
    try { await db.prepare(q).run(); } catch (e) { /* já existe */ }
  }
  try { await db.prepare(`UPDATE users SET role='seller', commission=-1 WHERE name='Azevedo' AND pin_hash LIKE 'hist-%' AND role='manager'`).run(); } catch (e) {}
  if (!("sales_cust" in have)) { try { await db.prepare(`CREATE INDEX IF NOT EXISTS sales_cust ON sales(customer_id)`).run(); } catch (e) {} }
  ready = true;
}

const SALT = "mta-pos-v1";
async function sha(s) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(SALT + s));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("");
}
const json = (d, status = 200, h = {}) => new Response(JSON.stringify(d), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...h } });
const err = (msg, status = 400) => json({ error: msg }, status);
// Data de Maputo (UTC+2)
const today = () => new Date(Date.now() + 2 * 3600e3).toISOString().slice(0, 10);
// Telefone normalizado: só dígitos; 9 dígitos a começar por 8 → +258
function normPhone(p) {
  const t = String(p || "").trim(); let d = t.replace(/\D/g, ""); if (!d) return "";
  if (t.startsWith("00")) d = d.slice(2);
  if (d.startsWith("258")) return d.length === 12 && /^2588[2-7]/.test(d) ? d : "";
  if (/^(\+|00)/.test(t)) return d.length >= 8 && d.length <= 15 ? d : "";
  return d.length === 9 && /^8[2-7]/.test(d) ? "258" + d : "";
}
async function upsertCustomer(db, { name, phone, source }) {
  const ph = normPhone(phone); if (!ph) return null;
  const ex = await db.prepare(`SELECT id,name FROM customers WHERE phone=?`).bind(ph).first();
  if (ex) { if (!ex.name && name) await db.prepare(`UPDATE customers SET name=?, updated=? WHERE id=?`).bind(name, Date.now(), ex.id).run(); return ex.id; }
  const r = await db.prepare(`INSERT INTO customers(name,phone,source,created,updated) VALUES(?,?,?,?,?)`).bind(name || "", ph, source || "", today(), Date.now()).run();
  return r.meta.last_row_id;
}
const CUST_STATS = `SELECT c.*, COUNT(s.id) n, COALESCE(SUM(s.subtotal),0) total, MAX(s.ts) last FROM customers c LEFT JOIN sales s ON s.customer_id=c.id AND s.void=0`;
// Hora de Maputo
const mzDay = ts => new Date(ts + 2 * 3600e3).toISOString().slice(0, 10);
const mzMin = ts => { const d = new Date(ts + 2 * 3600e3); return d.getUTCHours() * 60 + d.getUTCMinutes(); };
const hm2min = s => { const m = /^(\d{1,2}):(\d{2})$/.exec(s || ""); return m ? +m[1] * 60 + +m[2] : null; };
async function saveReviewPhoto(db, id, data) {
  if (!data) return;
  if (!/^data:image\/(jpeg|png|webp);base64,/.test(data) || data.length > 1500000) throw new Error("Foto inválida ou demasiado grande");
  await db.batch([db.prepare(`INSERT INTO review_photos(review_id,data) VALUES(?,?) ON CONFLICT(review_id) DO UPDATE SET data=excluded.data`).bind(id, data), db.prepare(`UPDATE reviews SET has_photo=1 WHERE id=?`).bind(id)]);
}
const okPhoto = d => typeof d === "string" && /^data:image\/(jpeg|png|webp);base64,/.test(d) && d.length <= 1500000;
const COR_LABEL = { ouro: "Dourado", prata: "Prateado", "-": "—" };

// Folha "Tabela de Preços e Margens" (Google Sheets, Dez 2026): peças, custos e conjuntos. Carregada uma vez; depois vive só no POS.
const PART_SEED = [
  ["CRUZ-DOU","Pingente crucifixo dourado","Pingentes","Guangzhou Olivia Jewelry Co., Ltd.",7,3],["CRUZ-PRA","Pingente crucifixo prateado","Pingentes","",6,3],
  ["ROSA-DOU","Pingente rosa dourado","Pingentes","",7,3],["ROSA-PRA","Pingente rosa prateado","Pingentes","",6,3],
  ["CURB2-DOU","Colar curb chain 2 mm 55 cm dourado","Chains 2mm","",4,5],["CURB2-PRA","Colar curb chain 2 mm 55 cm prateado","Chains 2mm","",2,5],
  ["ROPE3-DOU","Colar rope chain 3 mm 50 cm dourado","Chains 3mm","",8,10],["ROPE3-PRA","Colar rope chain 3 mm 50 cm prateado","Chains 3mm","",4,10],
  ["BUSS-DOU","Pingente bússola com zircónias dourado","Pingentes","",7,null],["BUSS-PRA","Pingente bússola com zircónias prateado","Pingentes","",6,null],
  ["VERDE-DOU","Pingente pedra verde rectangular dourado","Pingentes","",6,null],["VERDE-PRA","Pingente pedra verde rectangular prateado","Pingentes","",5,null],
  ["PRETA-DOU","Pingente pedra preta rectangular dourado","Pingentes","",6,null],["PRETA-PRA","Pingente pedra preta rectangular prateado","Pingentes","",5,null],
  ["CRUZP-DOU","Pingente cruz pequena 15,3 mm dourado","Pingentes","",5,null],["CRUZP-PRA","Pingente cruz pequena 15,3 mm prateado","Pingentes","",4,null],
  ["OVAL-DOU","Pingente oval com cruz e zircónias dourado","Pingentes","",5,null],["OVAL-PRA","Pingente oval com cruz e zircónias prateado","Pingentes","",4,null],
  ["MEDAL-DOU","Pingente medalha bússola dourado","Pingentes","",7,3],["MEDAL-PRA","Pingente medalha bússola prateado","Pingentes","",6,3]];
// só ligações certas (mesmo nome e preço na folha e no POS); as outras ficam para o Renato ligar no separador Preços
const RECIPE_SEED = [["crucifixo","ouro","CRUZ-DOU"],["crucifixo","ouro","CURB2-DOU"],["crucifixo","prata","CRUZ-PRA"],["crucifixo","prata","CURB2-PRA"],
  ["rosa","ouro","ROSA-DOU"],["rosa","ouro","CURB2-DOU"],["rosa","prata","ROSA-PRA"],["rosa","prata","CURB2-PRA"],
  ["fio-curb-2mm","ouro","CURB2-DOU"],["fio-curb-2mm","prata","CURB2-PRA"],["fio-rope-3mm","ouro","ROPE3-DOU"],["fio-rope-3mm","prata","ROPE3-PRA"]];

// conjuntos da folha que não existem como produto no POS (peças em product_recipe com product_id 'set:CODE', cor '-')
const SET_SEED = [
  ["COLAR-CRUZ-ROPE-DOU","Colar crucifixo + rope 3 mm dourado",null,["CRUZ-DOU","ROPE3-DOU"]],["COLAR-CRUZ-ROPE-PRA","Colar crucifixo + rope 3 mm prateado",null,["CRUZ-PRA","ROPE3-PRA"]],
  ["COLAR-ROSA-ROPE-DOU","Colar rosa + rope 3 mm dourado",null,["ROSA-DOU","ROPE3-DOU"]],["COLAR-ROSA-ROPE-PRA","Colar rosa + rope 3 mm prateado",null,["ROSA-PRA","ROPE3-PRA"]],
  ["CONJ-CRUZ-DUPLO-DOU","Conjunto crucifixo duplo (curb + rope) dourado",2200,["CRUZ-DOU","CURB2-DOU","ROPE3-DOU"]],["CONJ-CRUZ-DUPLO-PRA","Conjunto crucifixo duplo (curb + rope) prateado",2200,["CRUZ-PRA","CURB2-PRA","ROPE3-PRA"]],
  ["CONJ-ROSA-DUPLO-DOU","Conjunto rosa duplo (curb + rope) dourado",2200,["ROSA-DOU","CURB2-DOU","ROPE3-DOU"]],["CONJ-ROSA-DUPLO-PRA","Conjunto rosa duplo (curb + rope) prateado",2200,["ROSA-PRA","CURB2-PRA","ROPE3-PRA"]]];

async function auth(req, db) {
  const t = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!t) return null;
  const u = await db.prepare(`SELECT u.id,u.name,u.role,u.commission FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=? AND s.expires>? AND u.active=1`).bind(t, Date.now()).first();
  return u || null;
}


// Normaliza o texto livre dos artigos do histórico ("1 Colar Cuban 5 mm (55cm) + Anel simples T8") em peças agrupáveis
function histKey(t) {
  return String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/cruxifixo/g, "crucifixo").replace(/(\d)\s+mm/g, "$1mm").replace(/\b2\s*(in|em)\s*(1|one)\b/g, "2 em 1")
    .replace(/touch off god/g, "touch of god").replace(/da vinci/g, "davinci").replace(/\banei?s\b/g, "anel").replace(/\baneis\b/g, "anel")
    .replace(/\bcolares\b/g, "colar").replace(/\bmascotes\b/g, "mascote").replace(/\bmedalhas\b/g, "medalha").replace(/\bcubans\b/g, "cuban")
    .replace(/\bpingentes\b/g, "pingente").replace(/^(pingente|medalha)\b/, "colar").replace(/\s+/g, " ").trim();
}
function histParts(name) {
  const out = [];
  for (let p of String(name || "").split(/\s*\+\s*|\s*,\s*(?=[A-Za-zÀ-ú])|\s+e\s+(?=[A-ZÀ-Ú])/)) {
    p = p.replace(/\(.*?\)/g, " ").replace(/\(.*$/, " ").replace(/\)/g, " ").replace(/\bT\s*:?\s*\d+(\s*(e|\/)\s*\d+)*/gi, " ").replace(/\d+\s*cm\b/gi, " ").replace(/\btam\w*\b.*$/i, " ").replace(/\s+/g, " ").trim();
    let qty = 1; const m = /^(\d+)\s+(.*)$/.exec(p); if (m && +m[1] < 20) { qty = +m[1]; p = m[2]; }
    if (!p) continue;
    const key = histKey(p); if (!key) continue;
    const label = p.replace(/^(pingente|medalha)\b/i, "Colar").replace(/^./, c => c.toUpperCase());
    out.push({ key, label, qty });
  }
  return out.length ? out : [{ key: histKey(name), label: String(name || "").trim(), qty: 1 }];
}
async function assignReceipt(db, saleId) {
  // Nº de recibo contínuo (começa em 224); vendas importadas não gastam números
  const ro = await db.prepare(`SELECT v FROM settings WHERE k='receipt_offset'`).first();
  if (ro) await db.prepare(`UPDATE sales SET receipt=id+? WHERE receipt IS NULL AND imported=0 AND id+?>=224 AND id<?`).bind(+ro.v, +ro.v, saleId).run();
  const mx = await db.prepare(`SELECT MAX(receipt) m FROM sales`).first();
  const receipt = mx && mx.m ? mx.m + 1 : 224;
  await db.prepare(`UPDATE sales SET receipt=? WHERE id=?`).bind(receipt, saleId).run();
  return receipt;
}
async function saleDetail(db, where, binds) {
  const sales = (await db.prepare(`SELECT s.*, u.name AS seller FROM sales s JOIN users u ON u.id=s.user_id WHERE ${where} ORDER BY s.id`).bind(...binds).all()).results;
  if (!sales.length) return [];
  const ids = sales.map(s => s.id);
  const items = (await db.prepare(`SELECT * FROM sale_items WHERE sale_id IN (${ids.map(() => "?").join(",")}) ORDER BY id`).bind(...ids).all()).results;
  sales.forEach(s => s.items = items.filter(i => i.sale_id === s.id));
  return sales;
}

async function adjustStock(db, user, rows, reason) {
  // rows: [{product_id,cor,size,delta}] — só mexe em linhas que existem e têm número
  const out = [];
  for (const r of rows) {
    const cur = await db.prepare(`SELECT qty FROM stock WHERE product_id=? AND cor=? AND size=?`).bind(r.product_id, r.cor, r.size).first();
    if (!cur || cur.qty == null) continue;
    const after = Math.max(0, cur.qty + r.delta);
    out.push(db.prepare(`UPDATE stock SET qty=? WHERE product_id=? AND cor=? AND size=?`).bind(after, r.product_id, r.cor, r.size));
    out.push(db.prepare(`INSERT INTO stock_log(ts,user_id,product_id,cor,size,before,after,reason) VALUES(?,?,?,?,?,?,?,?)`).bind(Date.now(), user.id, r.product_id, r.cor, r.size, cur.qty, after, reason));
  }
  if (out.length) await db.batch(out);
}

function parseCSV(t) {
  const rows = []; let row = [], f = "", q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true; else if (c === ",") { row.push(f); f = ""; } else if (c === "\n") { row.push(f); rows.push(row); row = []; f = ""; } else if (c !== "\r") f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  return rows;
}
const csvCell = v => /[",\n]/.test(v) ? `"${String(v).replace(/"/g, '""')}"` : String(v);

export async function onRequest(ctx) {
  const { request: req, env, params } = ctx;
  const db = env.DB;
  if (!db) return err("Base de dados não ligada (binding DB em falta)", 500);
  await init(db);
  const path = "/" + (params.path || []).join("/");
  const m = req.method;
  const url = new URL(req.url);
  let body = {};
  if (m !== "GET" && m !== "HEAD") { try { body = await req.json(); } catch (e) { body = {}; } }

  // ---------- Público ----------
  if (path === "/stock" && m === "GET") {
    // Mesmo formato da Google Sheet: Categoria,Produto,Cor,Tamanho,Stock,ID
    const rows = (await db.prepare(`SELECT * FROM stock ORDER BY product_id,cor,size`).all()).results;
    const csv = ["Categoria,Produto,Cor,Tamanho,Stock,ID"].concat(rows.map(r => ["", "", COR_LABEL[r.cor] || r.cor, r.size === "-" ? "—" : r.size, r.qty == null ? "" : r.qty, r.product_id].map(csvCell).join(","))).join("\n");
    return new Response(csv, { headers: { "content-type": "text/csv; charset=utf-8", "cache-control": "public, max-age=30" } });
  }
  if (path === "/status" && m === "GET") {
    const n = await db.prepare(`SELECT COUNT(*) AS n FROM users`).first();
    return json({ ok: true, setup: n.n === 0 });
  }
  if (path === "/setup" && m === "POST") {
    const n = await db.prepare(`SELECT COUNT(*) AS n FROM users`).first();
    if (n.n > 0) return err("Já configurado", 403);
    const name = String(body.name || "").trim(), pin = String(body.pin || "");
    if (!name || !/^\d{4,8}$/.test(pin)) return err("Nome e PIN (4–8 dígitos) obrigatórios");
    await db.prepare(`INSERT INTO users(name,pin_hash,role,commission,created) VALUES(?,?, 'admin', 0, ?)`).bind(name, await sha(pin), today()).run();
    return json({ ok: true });
  }
  if (path === "/login" && m === "POST") {
    const ip = req.headers.get("cf-connecting-ip") || "x";
    const since = Date.now() - 15 * 60e3;
    const fails = await db.prepare(`SELECT COUNT(*) AS n FROM login_fail WHERE ip=? AND ts>?`).bind(ip, since).first();
    if (fails.n >= 10) return err("Demasiadas tentativas. Espera 15 minutos.", 429);
    const pin = String(body.pin || "");
    const u = await db.prepare(`SELECT id,name,role,commission FROM users WHERE pin_hash=? AND active=1`).bind(await sha(pin)).first();
    if (!u) { await db.prepare(`INSERT INTO login_fail(ip,ts) VALUES(?,?)`).bind(ip, Date.now()).run(); return err("PIN incorreto", 401); }
    const token = [...crypto.getRandomValues(new Uint8Array(24))].map(x => x.toString(16).padStart(2, "0")).join("");
    await db.batch([
      db.prepare(`INSERT INTO sessions(token,user_id,expires) VALUES(?,?,?)`).bind(token, u.id, Date.now() + 14 * 3600e3),
      db.prepare(`DELETE FROM sessions WHERE expires<?`).bind(Date.now()),
      db.prepare(`DELETE FROM login_fail WHERE ts<?`).bind(since),
    ]);
    return json({ token, user: u });
  }

  // Avaliações (públicas)
  if (path === "/reviews" && m === "GET") {
    const pid = url.searchParams.get("product");
    const cols = `id,product_id,name,city,rating,text,day,has_photo,CASE WHEN sale_id IS NOT NULL THEN 'compra' ELSE 'mta' END AS verified`;
    if (pid) {
      const rows = (await db.prepare(`SELECT ${cols} FROM reviews WHERE status='approved' AND product_id=? ORDER BY featured DESC, id DESC LIMIT 30`).bind(pid).all()).results;
      const agg = await db.prepare(`SELECT COUNT(*) n, AVG(rating) avg FROM reviews WHERE status='approved' AND product_id=?`).bind(pid).first();
      return new Response(JSON.stringify({ rows, n: agg.n, avg: agg.avg }), { headers: { "content-type": "application/json", "cache-control": "public, max-age=30" } });
    }
    const rows = (await db.prepare(`SELECT ${cols} FROM reviews WHERE status='approved' ORDER BY featured DESC, id DESC LIMIT 12`).all()).results;
    const agg = await db.prepare(`SELECT COUNT(*) n, AVG(rating) avg FROM reviews WHERE status='approved'`).first();
    return new Response(JSON.stringify({ rows, n: agg.n, avg: agg.avg }), { headers: { "content-type": "application/json", "cache-control": "public, max-age=30" } });
  }
  // Foto de produto criado no POS (pública, para o ecrã Vender)
  const ppM = path.match(/^\/products\/([^/]+)\/photo$/);
  if (ppM && m === "GET") {
    const r = await db.prepare(`SELECT data FROM product_photos WHERE product_id=?`).bind(decodeURIComponent(ppM[1])).first();
    const mm = r && /^data:(image\/[a-z]+);base64,(.*)$/.exec(r.data); if (!mm) return new Response("", { status: 404 });
    const bin = Uint8Array.from(atob(mm[2]), c => c.charCodeAt(0));
    return new Response(bin, { headers: { "content-type": mm[1], "cache-control": "public, max-age=604800" } });
  }
  const rpM = path.match(/^\/reviews\/(\d+)\/photo$/);
  if (rpM && m === "GET") {
    const r = await db.prepare(`SELECT p.data FROM reviews r JOIN review_photos p ON p.review_id=COALESCE(r.photo_of,r.id) WHERE r.id=? AND (r.status='approved' OR ?)`).bind(+rpM[1], url.searchParams.get("admin") ? 1 : 0).first();
    if (!r) return new Response("", { status: 404 });
    const mm = /^data:(image\/[a-z]+);base64,(.*)$/.exec(r.data); if (!mm) return new Response("", { status: 404 });
    const bin = Uint8Array.from(atob(mm[2]), c => c.charCodeAt(0));
    return new Response(bin, { headers: { "content-type": mm[1], "cache-control": "public, max-age=86400" } });
  }
  if (path === "/reviews/sale" && m === "GET") {
    const s = await db.prepare(`SELECT id,customer,day FROM sales WHERE id=? AND review_token=? AND void=0`).bind(+url.searchParams.get("s") || 0, url.searchParams.get("k") || "-").first();
    if (!s) return err("Link inválido ou expirado", 404);
    const items = (await db.prepare(`SELECT DISTINCT product_id,name FROM sale_items WHERE sale_id=?`).bind(s.id).all()).results;
    const done = await db.prepare(`SELECT COUNT(*) n FROM reviews WHERE sale_id=?`).bind(s.id).first();
    return json({ customer: (s.customer || "").split(" ")[0], items, done: done.n > 0 });
  }
  if (path === "/reviews/open" && m === "POST") {
    if (body.website) return json({ ok: true }); // armadilha anti-spam
    const ip = req.headers.get("cf-connecting-ip") || "";
    const recent = await db.prepare(`SELECT COUNT(*) n FROM reviews WHERE ip=? AND created>?`).bind(ip, Date.now() - 864e5).first();
    if (recent.n >= 3) return err("Já recebemos as tuas avaliações de hoje. Obrigado!", 429);
    const rating = Math.round(+body.rating || 0); if (rating < 1 || rating > 5) return err("Toca nas estrelas para avaliar");
    const name = String(body.name || "").trim().slice(0, 40); if (!name) return err("Escreve o teu nome");
    const text = String(body.text || "").trim().slice(0, 600); if (text.length < 3) return err("Escreve um pequeno comentário");
    const notes = String(body.phone || "").replace(/[^\d+ ]/g, "").slice(0, 20);
    const prods = [...new Set((Array.isArray(body.products) ? body.products : []).map(x => String(x).slice(0, 60)).filter(Boolean))].slice(0, 10);
    const pid = body.product_id || (prods.length === 1 ? prods[0] : null);
    const ins = await db.prepare(`INSERT INTO reviews(product_id,name,city,rating,text,source,status,day,created,ip,products) VALUES(?,?,?,?,?,?,'pending',?,?,?,?)`).bind(pid, name, String(body.city || "").trim().slice(0, 40), rating, text, "Site" + (notes ? " · " + notes : ""), today(), Date.now(), ip, prods.length > 1 ? JSON.stringify(prods) : null).run();
    try { await saveReviewPhoto(db, ins.meta.last_row_id, body.photo); } catch (e) { return err(e.message); }
    return json({ ok: true });
  }
  if (path === "/reviews/submit" && m === "POST") {
    if (body.website) return json({ ok: true }); // armadilha anti-spam
    const s = await db.prepare(`SELECT id FROM sales WHERE id=? AND review_token=? AND void=0`).bind(+body.s || 0, String(body.k || "-")).first();
    if (!s) return err("Link inválido", 403);
    const already = await db.prepare(`SELECT COUNT(*) n FROM reviews WHERE sale_id=?`).bind(s.id).first();
    if (already.n) return err("Esta compra já foi avaliada. Obrigado!");
    const name = String(body.name || "").trim().slice(0, 40), city = String(body.city || "").trim().slice(0, 40);
    if (!name) return err("Escreve o teu nome");
    const rating = Math.round(+body.rating || 0); if (rating < 1 || rating > 5) return err("Toca nas estrelas para avaliar");
    const prods = (await db.prepare(`SELECT DISTINCT product_id FROM sale_items WHERE sale_id=?`).bind(s.id).all()).results.map(r => r.product_id).filter(Boolean);
    const ip = req.headers.get("cf-connecting-ip") || "";
    const ins = await db.prepare(`INSERT INTO reviews(product_id,name,city,rating,text,source,status,sale_id,day,created,ip,products) VALUES(?,?,?,?,?,'Site','pending',?,?,?,?,?)`).bind(prods.length === 1 ? prods[0] : null, name, city, rating, String(body.text || "").trim().slice(0, 600), s.id, today(), Date.now(), ip, JSON.stringify(prods)).run();
    try { await saveReviewPhoto(db, ins.meta.last_row_id, body.photo); } catch (e) {}
    return json({ ok: true });
  }

  // Ponto (clock in/out) — só a partir do dispositivo da loja
  if (path === "/clock" && m === "POST") {
    const dev = await db.prepare(`SELECT token,name FROM devices WHERE token=? AND active=1`).bind(String(body.device || "")).first();
    if (!dev) return err("Este dispositivo não está autorizado a marcar ponto. Usa o tablet da loja.", 403);
    const ip = req.headers.get("cf-connecting-ip") || "x", since = Date.now() - 15 * 60e3;
    const fails = await db.prepare(`SELECT COUNT(*) AS n FROM login_fail WHERE ip=? AND ts>?`).bind(ip, since).first();
    if (fails.n >= 10) return err("Demasiadas tentativas. Espera 15 minutos.", 429);
    const u = await db.prepare(`SELECT id,name FROM users WHERE pin_hash=? AND active=1`).bind(await sha(String(body.pin || ""))).first();
    if (!u) { await db.prepare(`INSERT INTO login_fail(ip,ts) VALUES(?,?)`).bind(ip, Date.now()).run(); return err("PIN incorreto", 401); }
    const now = Date.now(), day = mzDay(now);
    const open = await db.prepare(`SELECT id,in_ts FROM shifts WHERE user_id=? AND day=? AND out_ts IS NULL ORDER BY id DESC LIMIT 1`).bind(u.id, day).first();
    const sch = await db.prepare(`SELECT start,end FROM schedules WHERE user_id=? AND dow=?`).bind(u.id, new Date(now + 2 * 3600e3).getUTCDay()).first();
    const tol = +(((await db.prepare(`SELECT v FROM settings WHERE k='late_tolerance'`).first()) || {}).v ?? 10);
    if (body.action === "status") return json({ name: u.name, open: !!open, in_ts: open ? open.in_ts : null });
    if (open) {
      await db.prepare(`UPDATE shifts SET out_ts=? WHERE id=?`).bind(now, open.id).run();
      const end = sch ? hm2min(sch.end) : null, mins = Math.round((now - open.in_ts) / 60e3);
      return json({ name: u.name, action: "saida", ts: now, worked: mins, extra: end != null ? Math.max(0, mzMin(now) - end) : null, early: end != null ? Math.max(0, end - mzMin(now)) : null });
    }
    await db.prepare(`INSERT INTO shifts(user_id,day,in_ts) VALUES(?,?,?)`).bind(u.id, day, now).run();
    const start = sch ? hm2min(sch.start) : null, late = start != null ? mzMin(now) - start : null;
    return json({ name: u.name, action: "entrada", ts: now, late: late != null && late > tol ? late : 0, scheduled: !!sch });
  }

  // ---------- Autenticado ----------
  const user = await auth(req, db);
  if (!user) return err("Sessão expirada", 401);
  const admin = user.role === "admin";
  const mgr = admin || user.role === "manager";

  if (path === "/logout" && m === "POST") {
    const t = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
    await db.prepare(`DELETE FROM sessions WHERE token=?`).bind(t).run();
    return json({ ok: true });
  }
  if (path === "/boot" && m === "GET") {
    const [rs, ru, rg] = await db.batch([db.prepare(`SELECT product_id,cor,size,qty FROM stock`), db.prepare(`SELECT id,name,role,commission,active,ot_rate, (pin_hash LIKE 'hist-%') hist FROM users ORDER BY id`), db.prepare(`SELECT k,v FROM settings`)]);
    const stock = rs.results, users = ru.results;
    const settings = Object.fromEntries(rg.results.map(r => [r.k, r.v]));
    return json({ user, stock, users, settings, today: today() });
  }

  // Vendas
  if (path === "/sales" && m === "POST") {
    const items = Array.isArray(body.items) ? body.items : [];
    if (!items.length) return err("Carrinho vazio");
    for (const i of items) { if (!i.product_id || !(i.qty > 0) || !(i.unit_price >= 0)) return err("Artigo inválido"); }
    let sellerId = user.id;
    if (body.user_id && body.user_id !== user.id) {
      if (!mgr) return err("Só a gerência pode registar em nome de outro vendedor", 403);
      sellerId = +body.user_id;
    }
    if (String(body.phone || "").trim() && !normPhone(body.phone)) return err("Número de telefone inválido. Um número de Moçambique tem 9 dígitos (ex: 84 123 4567).");
    const gross = items.reduce((a, i) => a + Math.round(i.unit_price) * Math.round(i.qty), 0);
    const discount = Math.max(0, Math.min(gross, Math.round(+body.discount || 0)));
    const total = gross - discount;
    const day = mgr && /^\d{4}-\d{2}-\d{2}$/.test(body.day || "") ? body.day : today();
    // Reserva: o cliente paga só o sinal agora; a venda regista o valor recebido e a reserva guarda o total
    let resv = null, subtotal = total;
    if (body.reserve) {
      const dep = Math.round(+String(body.reserve.deposit || "").replace(/\D/g, "") || 0);
      if (!(dep > 0) || dep >= total) return err("O sinal tem de ser maior que 0 e menor que o total da reserva.");
      if (!String(body.customer || "").trim() || !normPhone(body.phone)) return err("Numa reserva, o nome e o telefone do cliente são obrigatórios.");
      const rr = await db.prepare(`INSERT INTO reservations(day,ts,customer,phone,items,total,user_id,notes) VALUES(?,?,?,?,?,?,?,?)`).bind(day, Date.now(), String(body.customer).slice(0, 80), String(body.phone).slice(0, 30), items.map(i => `${Math.round(i.qty) > 1 ? Math.round(i.qty) + "× " : ""}${i.name}`).join(" + ").slice(0, 400), total, sellerId, (body.notes || "").slice(0, 300)).run();
      resv = { id: rr.meta.last_row_id, total, paid: dep, left: total - dep }; subtotal = dep;
    }
    const r = await db.prepare(`INSERT INTO sales(day,ts,user_id,channel,payment,delivery,subtotal,customer,phone,notes,reservation_id) VALUES(?,?,?,?,?,?,?,?,?,?,?)`)
      .bind(day, Date.now(), sellerId, body.channel || "Loja", body.payment || "", Math.round(+body.delivery || 0), subtotal, (body.customer || "").slice(0, 80), (body.phone || "").slice(0, 30), ((resv ? `Sinal da reserva R${resv.id} (total ${total})` + (body.notes ? " · " : "") : "") + (body.notes || "")).slice(0, 300), resv ? resv.id : null).run();
    const saleId = r.meta.last_row_id;
    if (discount) await db.prepare(`UPDATE sales SET discount=? WHERE id=?`).bind(discount, saleId).run();
    const reviewToken = [...crypto.getRandomValues(new Uint8Array(6))].map(x => x.toString(16).padStart(2, "0")).join("");
    await db.prepare(`UPDATE sales SET review_token=? WHERE id=?`).bind(reviewToken, saleId).run();
    const custId = await upsertCustomer(db, { name: (body.customer || "").slice(0, 80), phone: body.phone, source: body.channel });
    if (custId) await db.prepare(`UPDATE sales SET customer_id=? WHERE id=?`).bind(custId, saleId).run();
    if (custId && resv) await db.prepare(`UPDATE reservations SET customer_id=? WHERE id=?`).bind(custId, resv.id).run();
    if (body.campaign_id || body.source) await db.prepare(`UPDATE sales SET campaign_id=?, source=? WHERE id=?`).bind(body.campaign_id ? +body.campaign_id : null, (body.source || "").slice(0, 60), saleId).run();
    await db.batch(items.map(i => db.prepare(`INSERT INTO sale_items(sale_id,product_id,name,cor,size,qty,unit_price,list_price) VALUES(?,?,?,?,?,?,?,?)`)
      .bind(saleId, i.product_id, (i.name || "").slice(0, 120), i.cor || "-", i.size || "-", Math.round(i.qty), Math.round(i.unit_price), i.list_price == null ? null : Math.round(i.list_price))));
    await adjustStock(db, user, items.map(i => ({ product_id: i.product_id, cor: i.cor || "-", size: i.size || "-", delta: -Math.round(i.qty) })), `venda #${saleId}`);
    if ((body.channel || "") === "Delivery") {
      const q = body.dlv && typeof body.dlv === "object" ? body.dlv : {};
      const km = +q.km > 0 ? Math.round(+q.km * 10) / 10 : null;
      await db.prepare(`INSERT INTO deliveries(day,kind,sale_id,customer,phone,address,lat,lng,km,km_total,fee,status,notes,user_id,ts) VALUES(?,?,?,?,?,?,?,?,?,?,?,'Pendente',?,?,?)`)
        .bind(day, "Entrega", saleId, (body.customer || "").slice(0, 80), (body.phone || "").slice(0, 30), String(q.address || "").slice(0, 300), +q.lat || null, +q.lng || null, km, km ? Math.round(km * 20) / 10 : null, Math.round(+body.delivery || 0), "", user.id, Date.now()).run();
    }
    const n = await db.prepare(`SELECT COUNT(*) AS n FROM sales WHERE day=? AND id<=?`).bind(day, saleId).first();
    const receipt = await assignReceipt(db, saleId);
    return json({ ok: true, id: saleId, number: n.n, receipt, review: `s=${saleId}&k=${reviewToken}`, reservation: resv });
  }
  if (path === "/sales" && m === "GET") {
    const day = url.searchParams.get("day") || today();
    // uma só ida à base de dados (D1 batch) em vez de 4 pedidos seguidos
    const [sR, iR, roR, eR] = await db.batch([
      db.prepare(`SELECT s.*, u.name AS seller FROM sales s JOIN users u ON u.id=s.user_id WHERE s.day=? ORDER BY s.id`).bind(day),
      db.prepare(`SELECT * FROM sale_items WHERE sale_id IN (SELECT id FROM sales WHERE day=?) ORDER BY id`).bind(day),
      db.prepare(`SELECT v FROM settings WHERE k='receipt_offset'`),
      db.prepare(`SELECT e.*, u.name AS by_name FROM expenses e LEFT JOIN users u ON u.id=e.user_id WHERE e.day=? ORDER BY e.id`).bind(day)]);
    const sales = sR.results, items = iR.results, ro = roR.results[0];
    sales.forEach(s => s.items = items.filter(i => i.sale_id === s.id));
    if (ro) sales.forEach(x => { if (!x.receipt && !x.imported && x.id + +ro.v >= 224) x.receipt = x.id + +ro.v; });
    const expenses = eR.results;
    return json({ day, sales, expenses });
  }
  const voidM = path.match(/^\/sales\/(\d+)\/void$/);
  if (voidM && m === "POST") {
    if (!mgr) return err("Só a gerência pode anular vendas", 403);
    const s = (await saleDetail(db, "s.id=?", [+voidM[1]]))[0];
    if (!s) return err("Venda não encontrada", 404);
    if (s.void) return err("Já anulada");
    await db.prepare(`UPDATE sales SET void=1, void_by=?, void_reason=? WHERE id=?`).bind(user.id, (body.reason || "").slice(0, 200), s.id).run();
    await adjustStock(db, user, s.items.filter(i => i.product_id !== "resv" && i.product_id !== "hist").map(i => ({ product_id: i.product_id, cor: i.cor, size: i.size, delta: i.qty })), `anulação #${s.id}`);
    await db.prepare(`UPDATE deliveries SET status='Cancelada' WHERE sale_id=? AND status='Pendente'`).bind(s.id).run();
    return json({ ok: true });
  }

  const delM = path.match(/^\/sales\/(\d+)$/);
  if (delM && m === "DELETE") {
    if (!admin) return err("Só o admin pode apagar vendas", 403);
    const s = await db.prepare(`SELECT void FROM sales WHERE id=?`).bind(+delM[1]).first();
    if (!s) return err("Venda não encontrada", 404);
    if (!s.void) return err("Anula a venda primeiro (para o stock voltar)");
    await db.batch([db.prepare(`DELETE FROM sale_items WHERE sale_id=?`).bind(+delM[1]), db.prepare(`DELETE FROM sales WHERE id=?`).bind(+delM[1])]);
    return json({ ok: true });
  }



  // Reservas
  const resvPaid = async ids => { if (!ids.length) return {}; const o = {}; (await db.prepare(`SELECT reservation_id rid, SUM(subtotal) p, COUNT(*) n FROM sales WHERE void=0 AND reservation_id IN (${ids.map(() => "?").join(",")}) GROUP BY reservation_id`).bind(...ids).all()).results.forEach(x => o[x.rid] = x); return o; };
  if (path === "/reservations" && m === "GET") {
    const all = url.searchParams.get("all") === "1";
    const rows = (await db.prepare(`SELECT r.*, u.name by_name FROM reservations r LEFT JOIN users u ON u.id=r.user_id ${all ? "" : "WHERE r.status='Aberta'"} ORDER BY r.status='Aberta' DESC, r.id DESC LIMIT 200`).all()).results;
    const pd = await resvPaid(rows.map(r => r.id));
    const pays = rows.length ? (await db.prepare(`SELECT id, reservation_id rid, day, subtotal, payment, receipt FROM sales WHERE void=0 AND reservation_id IN (${rows.map(() => "?").join(",")}) ORDER BY id`).bind(...rows.map(r => r.id)).all()).results : [];
    rows.forEach(r => { r.paid = (r.prepaid || 0) + ((pd[r.id] || {}).p || 0); r.left = Math.max(0, r.total - r.paid); r.payments = pays.filter(p => p.rid === r.id); });
    return json({ rows });
  }
  if (path === "/reservations" && m === "POST") {
    // reserva antiga (sinal pago antes do POS): não mexe no stock
    if (!mgr) return err("Só a gerência", 403);
    const total = Math.round(+String(body.total || "").replace(/\D/g, "") || 0), pre = Math.round(+String(body.prepaid || "").replace(/\D/g, "") || 0);
    if (!(total > 0)) return err("Indica o valor total da reserva");
    if (pre >= total) return err("O valor já pago tem de ser menor que o total");
    if (!String(body.customer || "").trim()) return err("Indica o nome do cliente");
    if (String(body.phone || "").trim() && !normPhone(body.phone)) return err("Número de telefone inválido");
    const day = /^\d{4}-\d{2}-\d{2}$/.test(body.day || "") ? body.day : today();
    const custId = await upsertCustomer(db, { name: String(body.customer).slice(0, 80), phone: body.phone, source: "Loja" });
    const r = await db.prepare(`INSERT INTO reservations(day,ts,customer,phone,customer_id,items,total,prepaid,user_id,notes) VALUES(?,?,?,?,?,?,?,?,?,?)`).bind(day, Date.now(), String(body.customer).slice(0, 80), String(body.phone || "").slice(0, 30), custId || null, String(body.items || "").slice(0, 400), total, pre, user.id, ("Sinal pago antes do POS" + (body.notes ? " · " + body.notes : "")).slice(0, 300)).run();
    return json({ ok: true, id: r.meta.last_row_id });
  }
  const rsvPayM = path.match(/^\/reservations\/(\d+)\/pay$/);
  if (rsvPayM && m === "POST") {
    const rv = await db.prepare(`SELECT * FROM reservations WHERE id=?`).bind(+rsvPayM[1]).first();
    if (!rv) return err("Reserva não encontrada", 404);
    if (rv.status !== "Aberta") return err("Esta reserva já não está em aberto");
    const paid = (rv.prepaid || 0) + (((await resvPaid([rv.id]))[rv.id] || {}).p || 0), left = rv.total - paid;
    const amt = Math.round(+String(body.amount || "").replace(/\D/g, "") || 0);
    if (!(amt > 0)) return err("Indica o valor recebido");
    if (amt > left) return err(`O valor é maior do que o que falta (${left} MT)`);
    if (!body.payment) return err("Escolhe o meio de pagamento");
    let sellerId = user.id; if (body.user_id && +body.user_id !== user.id) { if (!mgr) return err("Só a gerência", 403); sellerId = +body.user_id; }
    const day = mgr && /^\d{4}-\d{2}-\d{2}$/.test(body.day || "") ? body.day : today();
    const fin = amt === left;
    const r = await db.prepare(`INSERT INTO sales(day,ts,user_id,channel,payment,delivery,subtotal,customer,phone,notes,customer_id,reservation_id,source) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .bind(day, Date.now(), sellerId, body.channel || "Loja", String(body.payment).slice(0, 40), Math.round(+body.delivery || 0), amt, rv.customer || "", rv.phone || "", `${fin ? "Restante" : "Pagamento"} da reserva R${rv.id} (total ${rv.total})`, rv.customer_id || null, rv.id, "Reserva").run();
    const saleId = r.meta.last_row_id;
    await db.prepare(`INSERT INTO sale_items(sale_id,product_id,name,cor,size,qty,unit_price,list_price) VALUES(?,?,?,?,?,1,?,?)`).bind(saleId, "resv", `${fin ? "Restante" : "Pagamento"} reserva R${rv.id}: ${rv.items || ""}`.slice(0, 120), "-", "-", amt, amt).run();
    if (fin) await db.prepare(`UPDATE reservations SET status='Concluída', closed_ts=? WHERE id=?`).bind(Date.now(), rv.id).run();
    const receipt = await assignReceipt(db, saleId);
    return json({ ok: true, id: saleId, receipt, done: fin, left: left - amt, paid: paid + amt, total: rv.total });
  }
  const rcM = path.match(/^\/reservations\/(\d+)\/cancel$/);
  if (rcM && m === "POST") {
    if (!mgr) return err("Só a gerência pode cancelar reservas", 403);
    const rv = await db.prepare(`SELECT * FROM reservations WHERE id=?`).bind(+rcM[1]).first();
    if (!rv || rv.status !== "Aberta") return err("Reserva não está em aberto");
    // devolve ao stock as peças que saíram com o sinal
    const it = (await db.prepare(`SELECT i.product_id, i.cor, i.size, i.qty FROM sale_items i JOIN sales s ON s.id=i.sale_id WHERE s.reservation_id=? AND s.void=0 AND i.product_id NOT IN ('resv','hist')`).bind(rv.id).all()).results;
    if (it.length) await adjustStock(db, user, it.map(i => ({ product_id: i.product_id, cor: i.cor, size: i.size, delta: i.qty })), `reserva R${rv.id} cancelada`);
    await db.prepare(`UPDATE reservations SET status='Cancelada', closed_ts=?, notes=TRIM(COALESCE(notes,'') || ' · cancelada: ' || ?) WHERE id=?`).bind(Date.now(), String(body.reason || "").slice(0, 120), rv.id).run();
    return json({ ok: true });
  }

  // Fecho do dia (contagem da gaveta)
  const cashBalQ = () => db.prepare(`SELECT (SELECT COALESCE(SUM(subtotal+delivery),0) FROM sales WHERE void=0 AND imported=0 AND payment='Cash') - (SELECT COALESCE(SUM(amount),0) FROM expenses WHERE paid_cash=1) + (SELECT COALESCE(SUM(CASE WHEN type='recolha' THEN -amount ELSE amount END),0) FROM cash_moves) t`);
  const cashBalance = async () => (await cashBalQ().first()).t;
  if (path === "/close" && m === "GET") {
    const day = /^\d{4}-\d{2}-\d{2}$/.test(url.searchParams.get("day") || "") ? url.searchParams.get("day") : today();
    const [cR, aR, bR] = await db.batch([
      db.prepare(`SELECT c.*, u.name by_name FROM day_close c LEFT JOIN users u ON u.id=c.user_id WHERE c.day=?`).bind(day),
      db.prepare(`SELECT COUNT(*) n FROM sales WHERE day=? AND void=0 AND ts>(SELECT ts FROM day_close WHERE day=?)`).bind(day, day),
      cashBalQ()]);
    const c = cR.results[0];
    const after = c ? aR.results[0].n : 0;
    return json({ close: c || null, after, balance: day === today() ? bR.results[0].t : null });
  }
  if (path === "/close" && m === "POST") {
    const day = /^\d{4}-\d{2}-\d{2}$/.test(body.day || "") ? body.day : today();
    if (day > today()) return err("Não se pode fechar um dia futuro");
    if (day !== today() && !mgr) return err("Só a gerência pode fechar dias anteriores", 403);
    const prev = await db.prepare(`SELECT * FROM day_close WHERE day=?`).bind(day).first();
    if (prev && !mgr) {
      const after = (await db.prepare(`SELECT COUNT(*) n FROM sales WHERE day=? AND void=0 AND ts>?`).bind(day, prev.ts).first()).n;
      if (!after) return err("Este dia já está fechado", 403);
    }
    const DEN = [1000, 500, 200, 100, 50, 20, 10, 5, 2, 1];
    const bd = {}; let counted = 0;
    for (const d of DEN) { const n = Math.max(0, Math.floor(+((body.breakdown || {})[d]) || 0)); if (n) { bd[d] = n; counted += n * d; } }
    if (body.counted != null && body.counted !== "" && !Object.keys(bd).length) counted = Math.round(+body.counted) || 0;
    const expected = await cashBalance();
    const diff = counted - expected;
    const tot = await db.prepare(`SELECT COUNT(*) n, COALESCE(SUM(subtotal+delivery),0) t FROM sales WHERE day=? AND void=0`).bind(day).first();
    const ts = Date.now();
    await db.prepare(`INSERT INTO day_close(day,ts,user_id,expected,counted,diff,breakdown,notes,sales_n,sales_total) VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(day) DO UPDATE SET ts=excluded.ts,user_id=excluded.user_id,expected=excluded.expected,counted=excluded.counted,diff=excluded.diff,breakdown=excluded.breakdown,notes=excluded.notes,sales_n=excluded.sales_n,sales_total=excluded.sales_total`)
      .bind(day, ts, user.id, expected, counted, diff, JSON.stringify(bd), String(body.notes || "").slice(0, 300), tot.n, tot.t).run();
    // O saldo da caixa passa a ser o que foi contado; a diferença fica registada no fecho
    if (diff) await db.prepare(`INSERT INTO cash_moves(ts,day,type,amount,user_id,notes) VALUES(?,?,?,?,?,?)`).bind(ts, today(), "ajuste", diff, user.id, `diferença no fecho de ${day.split("-").reverse().join("/")}`).run();
    return json({ ok: true, expected, counted, diff });
  }
  const clM = path.match(/^\/close\/(\d{4}-\d{2}-\d{2})$/);
  if (clM && m === "DELETE") {
    if (!mgr) return err("Só a gerência pode reabrir o dia", 403);
    await db.prepare(`DELETE FROM day_close WHERE day=?`).bind(clM[1]).run();
    return json({ ok: true });
  }


  // Importar histórico de vendas (Jan–Nov 2026) em blocos
  if (path === "/import/history" && m === "POST") {
    if (!admin) return err("Só o admin", 403);
    const is25 = (body && body.set) === "2025" || url.searchParams.get("set") === "2025";
    const DATA = is25 ? HIST25 : HIST, KN = is25 ? "hist25_next" : "hist_next", KD = is25 ? "hist25_done" : "hist_done";
    const done = await db.prepare(`SELECT v FROM settings WHERE k=?`).bind(KD).first();
    if (done) return json({ ok: true, done: true, total: DATA.length, next: DATA.length });
    const from = +((await db.prepare(`SELECT v FROM settings WHERE k=?`).bind(KN).first()) || { v: 0 }).v;
    const chunk = DATA.slice(from, from + 80);
    // vendedores
    const nk = x => String(x || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
    let users = (await db.prepare(`SELECT id,name FROM users`).all()).results;
    const uid = {};
    for (const nm of [...new Set(chunk.map(r => r[9] || "(sem vendedor)"))]) {
      let u = users.find(x => nk(x.name) === nk(nm)) || users.find(x => nk(x.name).split(" ")[0] === nk(nm));
      if (!u) {
        const role = nm === "(sem vendedor)" ? "admin" : "seller";
        const r = await db.prepare(`INSERT INTO users(name,pin_hash,role,commission,active,created) VALUES(?,?,?,?,0,?)`).bind(nm, "hist-" + crypto.randomUUID(), role, nm === "Azevedo" ? -1 : 0, today()).run();
        u = { id: r.meta.last_row_id, name: nm }; users.push(u);
      }
      uid[nm] = u.id;
    }
    // clientes
    const phones = [...new Set(chunk.map(r => normPhone(r[2])).filter(Boolean))];
    if (phones.length) {
      await db.batch(phones.map(ph => { const r = chunk.find(x => normPhone(x[2]) === ph); return db.prepare(`INSERT INTO customers(name,phone,source,created,updated) VALUES(?,?,?,?,?) ON CONFLICT(phone) DO NOTHING`).bind(r[3] || "", ph, "Histórico", r[0], Date.now()); }));
    }
    const cmap = {};
    if (phones.length) (await db.prepare(`SELECT id,phone FROM customers WHERE phone IN (${phones.map(() => "?").join(",")})`).bind(...phones).all()).results.forEach(c => cmap[c.phone] = c.id);
    // vendas
    const ins = await db.batch(chunk.map((r, i) => db.prepare(`INSERT INTO sales(day,ts,user_id,channel,payment,delivery,subtotal,customer,phone,notes,customer_id,source,imported) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,1) RETURNING id`)
      .bind(r[0], Date.parse(r[0] + "T12:00:00+02:00") + (from + i) * 1000, uid[r[9] || "(sem vendedor)"], r[8], r[7], r[6] || 0, r[5], r[3] || "", r[2] || "", (r[10] ? r[10] + " · " : "") + "importado", cmap[normPhone(r[2])] || null, "Histórico")));
    const COR = { P: "prata", D: "ouro" };
    await db.batch(chunk.map((r, i) => db.prepare(`INSERT INTO sale_items(sale_id,product_id,name,cor,size,qty,unit_price,list_price) VALUES(?,?,?,?,?,1,?,?)`)
      .bind(ins[i].results[0].id, "hist", r[1], COR[r[4]] || (r[4] ? r[4] : "-"), "-", r[5], r[5])));
    const next = from + chunk.length;
    await db.prepare(`INSERT INTO settings(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v`).bind(KN, String(next)).run();
    if (next >= DATA.length) {
      await db.prepare(`INSERT INTO settings(k,v) VALUES(?,?) ON CONFLICT(k) DO NOTHING`).bind(KD, today()).run();
      // correção feita na folha depois da 1.ª importação: transporte de 23/11/2026 passou de 100 para 200
      if (is25) await db.prepare(`UPDATE sales SET delivery=200 WHERE imported=1 AND day='2026-11-23' AND delivery=100 AND id IN (SELECT sale_id FROM sale_items WHERE name='Colar rope 3mm + anel ARC T:9 + mascote cuban 3mm')`).run();
    }
    return json({ ok: true, done: next >= DATA.length, total: DATA.length, next });
  }

  // Despesas
  if (path === "/expenses" && m === "POST") {
    const amount = Math.round(+body.amount || 0);
    if (!(amount > 0)) return err("Valor inválido");
    const day = mgr && /^\d{4}-\d{2}-\d{2}$/.test(body.day || "") ? body.day : today();
    if (!mgr && await db.prepare(`SELECT 1 FROM day_close WHERE day=?`).bind(day).first()) return err("Este dia já foi fechado. Pede à gerência para reabrir.", 403);
    await db.prepare(`INSERT INTO expenses(day,type,amount,notes,user_id,ts,paid_cash) VALUES(?,?,?,?,?,?,?)`).bind(day, (body.type || "Outros").slice(0, 60), amount, (body.notes || "").slice(0, 200), user.id, Date.now(), body.paid_cash === 0 ? 0 : 1).run();
    return json({ ok: true });
  }
  const expDel = path.match(/^\/expenses\/(\d+)$/);
  if (expDel && m === "DELETE") {
    if (!mgr) return err("Só a gerência pode apagar despesas", 403);
    await db.prepare(`DELETE FROM expenses WHERE id=?`).bind(+expDel[1]).run();
    return json({ ok: true });
  }

  // Produtos novos criados no POS (admin): ficam em settings.extra_products e juntam-se ao products.json
  if (path === "/products" && m === "POST") {
    if (!admin) return err("Só o admin pode adicionar produtos", 403);
    const name = String(body.name || "").trim().slice(0, 60), cat = String(body.cat || "").trim().slice(0, 40);
    if (!name || !cat) return err("Nome e categoria são obrigatórios");
    const price = Math.max(0, Math.round(+body.price || 0));
    const cores = (Array.isArray(body.cores) ? body.cores : []).filter(c => c === "ouro" || c === "prata");
    const sizes = [...new Set((Array.isArray(body.sizes) ? body.sizes : []).map(x => String(x).trim().slice(0, 12)).filter(Boolean))].slice(0, 20);
    const base = await env.ASSETS.fetch(new URL("/pos/products.json", req.url)).then(r => r.json()).catch(() => []);
    const cur = await db.prepare(`SELECT v FROM settings WHERE k='extra_products'`).first();
    let extra = []; try { extra = JSON.parse((cur || {}).v || "[]"); } catch (e) {}
    const slug = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "produto";
    const taken = new Set(base.concat(extra).map(p => p.id));
    let id = slug, i = 2; while (taken.has(id)) id = slug + "-" + i++;
    const TIPO = { "Colar com Pingente": "Pingente", "Pingentes": "Pingente", "Colares": "Colar", "Mascotes": "Mascote", "Anéis": "Anel", "Magnolia": "Anel", "Pérolas": "Pérolas", "Brincos": "Brincos", "Caixinha MTA": "Embalagem" };
    const p = { id, name, cat, tipo: TIPO[cat] || cat, price, mats: cores.length > 0, sizes, img: false, added: today(), by: user.name };
    if (cores.length === 1) p.onlyMats = cores;
    if (body.photo && !okPhoto(body.photo)) return err("Foto inválida ou demasiado grande");
    if (body.photo) p.photo = Date.now();
    extra.push(p);
    await db.batch([db.prepare(`INSERT INTO settings(k,v) VALUES('extra_products',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v`).bind(JSON.stringify(extra)),
      ...(body.photo ? [db.prepare(`INSERT INTO product_photos(product_id,data) VALUES(?,?) ON CONFLICT(product_id) DO UPDATE SET data=excluded.data`).bind(id, body.photo)] : [])]);
    return json({ ok: true, product: p });
  }
  const pM = path.match(/^\/products\/([^/]+)$/);
  if (pM && m === "PUT") {
    if (!admin) return err("Só o admin pode editar produtos", 403);
    const id = decodeURIComponent(pM[1]);
    const cur = await db.prepare(`SELECT v FROM settings WHERE k='extra_products'`).first();
    let extra = []; try { extra = JSON.parse((cur || {}).v || "[]"); } catch (e) {}
    const p = extra.find(x => x.id === id); if (!p) return err("Só se podem editar produtos criados no POS", 404);
    const name = String(body.name || "").trim().slice(0, 60), cat = String(body.cat || "").trim().slice(0, 40);
    if (!name || !cat) return err("Nome e categoria são obrigatórios");
    if (body.photo && !okPhoto(body.photo)) return err("Foto inválida ou demasiado grande");
    const cores = (Array.isArray(body.cores) ? body.cores : []).filter(c => c === "ouro" || c === "prata");
    const sizes = [...new Set((Array.isArray(body.sizes) ? body.sizes : []).map(x => String(x).trim().slice(0, 12)).filter(Boolean))].slice(0, 20);
    const TIPO = { "Colar com Pingente": "Pingente", "Pingentes": "Pingente", "Colares": "Colar", "Mascotes": "Mascote", "Anéis": "Anel", "Magnolia": "Anel", "Pérolas": "Pérolas", "Brincos": "Brincos", "Caixinha MTA": "Embalagem" };
    Object.assign(p, { name, cat, tipo: TIPO[cat] || cat, price: Math.max(0, Math.round(+body.price || 0)), mats: cores.length > 0, sizes });
    if (cores.length === 1) p.onlyMats = cores; else delete p.onlyMats;
    if (body.photo) p.photo = Date.now();
    // apaga o stock das variantes que deixaram de existir
    const keep = new Set((cores.length ? cores : ["-"]).flatMap(c => (sizes.length ? sizes : ["-"]).map(z => c + "|" + z)));
    const old = (await db.prepare(`SELECT cor,size FROM stock WHERE product_id=?`).bind(id).all()).results.filter(r => !keep.has(r.cor + "|" + r.size));
    await db.batch([db.prepare(`INSERT INTO settings(k,v) VALUES('extra_products',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v`).bind(JSON.stringify(extra)),
      ...(body.photo ? [db.prepare(`INSERT INTO product_photos(product_id,data) VALUES(?,?) ON CONFLICT(product_id) DO UPDATE SET data=excluded.data`).bind(id, body.photo)] : []),
      ...old.map(r => db.prepare(`DELETE FROM stock WHERE product_id=? AND cor=? AND size=?`).bind(id, r.cor, r.size))]);
    return json({ ok: true, product: p });
  }
  if (ppM && m === "PUT") {
    if (!admin) return err("Só o admin", 403);
    const id = decodeURIComponent(ppM[1]);
    if (!okPhoto(body.photo)) return err("Foto inválida ou demasiado grande");
    const cur = await db.prepare(`SELECT v FROM settings WHERE k='extra_products'`).first();
    let extra = []; try { extra = JSON.parse((cur || {}).v || "[]"); } catch (e) {}
    const p = extra.find(x => x.id === id); if (!p) return err("Só para produtos criados no POS", 404);
    p.photo = Date.now();
    await db.batch([db.prepare(`INSERT INTO product_photos(product_id,data) VALUES(?,?) ON CONFLICT(product_id) DO UPDATE SET data=excluded.data`).bind(id, body.photo),
      db.prepare(`INSERT INTO settings(k,v) VALUES('extra_products',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v`).bind(JSON.stringify(extra))]);
    return json({ ok: true, photo: p.photo });
  }
  if (path.startsWith("/products/") && m === "DELETE") {
    if (!admin) return err("Só o admin", 403);
    const id = decodeURIComponent(path.slice(10));
    const cur = await db.prepare(`SELECT v FROM settings WHERE k='extra_products'`).first();
    let extra = []; try { extra = JSON.parse((cur || {}).v || "[]"); } catch (e) {}
    if (!extra.some(p => p.id === id)) return err("Só se podem remover produtos criados no POS", 404);
    await db.batch([db.prepare(`INSERT INTO settings(k,v) VALUES('extra_products',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v`).bind(JSON.stringify(extra.filter(p => p.id !== id))), db.prepare(`DELETE FROM stock WHERE product_id=?`).bind(id), db.prepare(`DELETE FROM product_photos WHERE product_id=?`).bind(id)]);
    return json({ ok: true });
  }

  // Stock (admin)
  if (path === "/stock" && m === "PUT") {
    if (!admin) return err("Só o admin pode alterar stock", 403);
    const rows = Array.isArray(body.rows) ? body.rows : [];
    const stmts = [];
    for (const r of rows) {
      if (!r.product_id) continue;
      const cor = r.cor || "-", size = String(r.size || "-");
      const qty = r.qty === "" || r.qty == null ? null : Math.max(0, Math.round(+r.qty));
      const cur = await db.prepare(`SELECT qty FROM stock WHERE product_id=? AND cor=? AND size=?`).bind(r.product_id, cor, size).first();
      stmts.push(db.prepare(`INSERT INTO stock(product_id,cor,size,qty) VALUES(?,?,?,?) ON CONFLICT(product_id,cor,size) DO UPDATE SET qty=excluded.qty`).bind(r.product_id, cor, size, qty));
      if (!cur || cur.qty !== qty) stmts.push(db.prepare(`INSERT INTO stock_log(ts,user_id,product_id,cor,size,before,after,reason) VALUES(?,?,?,?,?,?,?,?)`).bind(Date.now(), user.id, r.product_id, cor, size, cur ? cur.qty : null, qty, body.reason || "ajuste manual"));
    }
    for (let i = 0; i < stmts.length; i += 80) await db.batch(stmts.slice(i, i + 80));
    return json({ ok: true, n: rows.length });
  }
  if (path === "/stock/import" && m === "POST") {
    if (!admin) return err("Só o admin", 403);
    const src = String(body.url || "");
    if (!/^https:\/\/docs\.google\.com\/spreadsheets\//.test(src)) return err("Link inválido");
    const t = await (await fetch(src)).text();
    const MK = { dourado: "ouro", prateado: "prata" };
    const rows = parseCSV(t).slice(1).map(r => ({ product_id: (r[5] || "").trim(), cor: MK[(r[2] || "").trim().toLowerCase()] || "-", size: ((r[3] || "").trim().replace(/^—$/, "-")) || "-", qty: (r[4] || "").trim() })).filter(r => r.product_id);
    const stmts = rows.map(r => db.prepare(`INSERT INTO stock(product_id,cor,size,qty) VALUES(?,?,?,?) ON CONFLICT(product_id,cor,size) DO UPDATE SET qty=excluded.qty`).bind(r.product_id, r.cor, r.size, r.qty === "" || isNaN(+r.qty) ? null : Math.max(0, Math.round(+r.qty))));
    for (let i = 0; i < stmts.length; i += 80) await db.batch(stmts.slice(i, i + 80));
    await db.prepare(`INSERT INTO stock_log(ts,user_id,product_id,cor,size,before,after,reason) VALUES(?,?,?,?,?,?,?,?)`).bind(Date.now(), user.id, "*", "", "", null, rows.length, "importação Google Sheet").run();
    return json({ ok: true, n: rows.length, withQty: rows.filter(r => r.qty !== "").length });
  }
  if (path === "/stock/log" && m === "GET") {
    const pid = url.searchParams.get("product");
    const rows = (await db.prepare(`SELECT l.*, u.name AS by_name FROM stock_log l LEFT JOIN users u ON u.id=l.user_id ${pid ? "WHERE l.product_id=?" : ""} ORDER BY l.id DESC LIMIT 200`).bind(...(pid ? [pid] : [])).all()).results;
    return json({ rows });
  }

  // Equipa (admin)
  if (path === "/users" && m === "POST") {
    if (!admin) return err("Só o admin", 403);
    const name = String(body.name || "").trim(), pin = String(body.pin || "");
    if (!name || !/^\d{4,8}$/.test(pin)) return err("Nome e PIN (4–8 dígitos) obrigatórios");
    try {
      await db.prepare(`INSERT INTO users(name,pin_hash,role,commission,created) VALUES(?,?,?,?,?)`).bind(name, await sha(pin), (["admin","manager"].includes(body.role) ? body.role : "seller"), Math.max(0, +body.commission || 0), today()).run();
    } catch (e) { return err("Esse PIN já está a ser usado. Escolhe outro."); }
    return json({ ok: true });
  }
  const uM = path.match(/^\/users\/(\d+)$/);
  if (uM && m === "PUT") {
    if (!admin) return err("Só o admin", 403);
    const id = +uM[1];
    if (id === user.id && (body.active === 0 || (body.role && body.role !== "admin"))) return err("Não podes desativar ou despromover a tua própria conta");
    const sets = [], b = [];
    if (body.name) { sets.push("name=?"); b.push(String(body.name).trim()); }
    if (body.pin) { if (!/^\d{4,8}$/.test(body.pin)) return err("PIN 4–8 dígitos"); sets.push("pin_hash=?"); b.push(await sha(String(body.pin))); }
    if (body.role) { sets.push("role=?"); b.push((["admin","manager"].includes(body.role) ? body.role : "seller")); }
    if (body.commission != null) { sets.push("commission=?"); b.push(+body.commission < 0 ? -1 : Math.max(0, +body.commission || 0)); }
    if (body.active != null) { sets.push("active=?"); b.push(body.active ? 1 : 0); }
    if (!sets.length) return err("Nada para alterar");
    try { await db.prepare(`UPDATE users SET ${sets.join(",")} WHERE id=?`).bind(...b, id).run(); }
    catch (e) { return err("Esse PIN já está a ser usado. Escolhe outro."); }
    if (body.active === 0 || body.pin) await db.prepare(`DELETE FROM sessions WHERE user_id=?`).bind(id).run();
    return json({ ok: true });
  }

  // Clientes
  if (path === "/customers/lookup" && m === "GET") {
    const ph = normPhone(url.searchParams.get("phone"));
    if (!ph) return json({ customer: null });
    const c = await db.prepare(`${CUST_STATS} WHERE c.phone=? GROUP BY c.id`).bind(ph).first();
    return json({ customer: c || null });
  }

  if (path === "/customers/insights" && m === "GET") {
    if (!mgr) return err("Só a gerência", 403);
    const per = url.searchParams.get("per") === "week" ? "week" : "month";
    const sales = (await db.prepare(`SELECT s.day, s.customer_id cid, s.subtotal, s.source, s.channel, c.source csrc FROM sales s LEFT JOIN customers c ON c.id=s.customer_id WHERE s.void=0 ORDER BY s.day, s.id`).all()).results;
    const totalCust = (await db.prepare(`SELECT COUNT(*) n FROM customers`).first()).n;
    const T = today();
    const wk = d => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7)); return x.toISOString().slice(0, 10); };
    const key = d => per === "week" ? wk(d) : d.slice(0, 7);
    const C = {}; // por cliente
    const P = {}; // por período
    const NEWSRC = {}; let anon = 0, anonV = 0;
    const normSrc = x => { x = String(x || "").trim(); if (!x || x === "Histórico") return "Sem origem"; if (/insta/i.test(x)) return "Instagram"; if (/face/i.test(x)) return "Facebook"; if (/whats/i.test(x)) return "WhatsApp"; if (/habitual/i.test(x)) return "Cliente habitual"; if (/passou|loja/i.test(x)) return "Passou na loja"; if (/recom/i.test(x)) return "Recomendação"; return x; };
    for (const r of sales) {
      const k = key(r.day); const p = P[k] = P[k] || { k, sales: 0, value: 0, anon: 0, anonV: 0, nw: 0, ret: 0, nwV: 0, retV: 0, cust: new Set() };
      p.sales++; p.value += r.subtotal;
      if (!r.cid) { p.anon++; p.anonV += r.subtotal; anon++; anonV += r.subtotal; continue; }
      let c = C[r.cid];
      if (!c) { c = C[r.cid] = { first: r.day, fk: k, last: r.day, n: 0, v: 0, days: [] }; const src = r.source === "Histórico" ? ({ Loja: "Loja (histórico)", WhatsApp: "WhatsApp (histórico)", Delivery: "Delivery (histórico)", Evento: "Evento (histórico)" }[r.channel] || "Sem origem") : normSrc(r.source || r.csrc); NEWSRC[k] = NEWSRC[k] || {}; NEWSRC[k][src] = (NEWSRC[k][src] || 0) + 1; }
      if (c.fk === k) { if (!p.cust.has(r.cid)) p.nw++; p.nwV += r.subtotal; } else { if (!p.cust.has(r.cid)) p.ret++; p.retV += r.subtotal; }
      p.cust.add(r.cid); c.n++; c.v += r.subtotal; c.last = r.day; if (!c.days.includes(r.day)) c.days.push(r.day);
    }
    const cs = Object.values(C), buyers = cs.length;
    const repeat = cs.filter(c => c.days.length >= 2).length;
    const dd = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
    const gaps = cs.filter(c => c.days.length >= 2).map(c => dd(c.days[0], c.days[1])).sort((a, b) => a - b);
    const minus = n => new Date(Date.parse(T) - n * 864e5).toISOString().slice(0, 10);
    const active90 = cs.filter(c => c.last >= minus(90)).length;
    const lapsed = cs.filter(c => c.days.length >= 2 && c.last < minus(90)).length;
    const periods = Object.values(P).sort((a, b) => a.k < b.k ? 1 : -1).slice(0, per === "week" ? 16 : 13).map(p => ({ k: p.k, sales: p.sales, value: p.value, anon: p.anon, anonV: p.anonV, nw: p.nw, ret: p.ret, nwV: p.nwV, retV: p.retV, src: NEWSRC[p.k] || {} }));
    const srcAll = {}; Object.values(NEWSRC).forEach(o => Object.entries(o).forEach(([a, b]) => srcAll[a] = (srcAll[a] || 0) + b));
    const top = (await db.prepare(`${CUST_STATS} GROUP BY c.id HAVING n>0 ORDER BY total DESC LIMIT 10`).all()).results.map(x => ({ id: x.id, name: x.name, phone: x.phone, n: x.n, total: x.total, last: x.last }));
    return json({
      per, curK: key(T), prevK: per === "week" ? wk(minus(7)) : minus(+T.slice(8, 10)).slice(0, 7), totalCust, buyers, repeat, repeatPct: buyers ? Math.round(repeat * 100 / buyers) : 0,
      avgSpend: buyers ? Math.round(cs.reduce((a, c) => a + c.v, 0) / buyers) : 0,
      avgOrders: buyers ? Math.round(cs.reduce((a, c) => a + c.n, 0) / buyers * 10) / 10 : 0,
      medGap: gaps.length ? gaps[Math.floor(gaps.length / 2)] : null, active90, lapsed,
      identPct: sales.length ? Math.round((sales.length - anon) * 100 / sales.length) : 0, anon, anonV,
      periods, srcAll, top,
    });
  }
  if (path === "/customers" && m === "GET") {
    if (!mgr) return err("Só a gerência", 403);
    // liga vendas antigas com telefone a clientes
    const orphan = (await db.prepare(`SELECT id,customer,phone,channel FROM sales WHERE customer_id IS NULL AND phone<>'' LIMIT 300`).all()).results;
    for (const o of orphan) { const cid = await upsertCustomer(db, { name: o.customer, phone: o.phone, source: o.channel }); await db.prepare(`UPDATE sales SET customer_id=? WHERE id=?`).bind(cid || 0, o.id).run(); }
    const q = (url.searchParams.get("q") || "").trim();
    const sort = { total: "total DESC", last: "last DESC", name: "c.name COLLATE NOCASE" }[url.searchParams.get("sort")] || "last DESC";
    const where = q ? `WHERE c.name LIKE ? OR c.phone LIKE ? OR c.instagram LIKE ?` : "";
    const b = q ? [`%${q}%`, `%${q.replace(/\D/g, "") || q}%`, `%${q}%`] : [];
    const rows = (await db.prepare(`${CUST_STATS} ${where} GROUP BY c.id ORDER BY ${sort} LIMIT 300`).bind(...b).all()).results;
    const tot = await db.prepare(`SELECT COUNT(*) n FROM customers`).first();
    return json({ rows, total: tot.n });
  }
  if (path === "/customers.csv" && m === "GET") {
    if (!mgr) return err("Só a gerência", 403);
    const rows = (await db.prepare(`${CUST_STATS} GROUP BY c.id ORDER BY c.name COLLATE NOCASE`).all()).results;
    const head = "Nome,Telefone,Compras,Total gasto (MT),Última compra,Aniversário,Tamanho anel,Tamanho mascote,Instagram,Origem,Notas,Cliente desde";
    const csv = [head].concat(rows.map(r => [r.name, "+" + r.phone, r.n, r.total, r.last ? new Date(r.last + 7200e3).toISOString().slice(0, 10) : "", r.birthday || "", r.ring_size || "", r.wrist_size || "", r.instagram || "", r.source || "", r.notes || "", r.created || ""].map(v => csvCell(v ?? "")).join(","))).join("\n");
    return new Response("﻿" + csv, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="clientes-mta-${today()}.csv"`, "cache-control": "no-store" } });
  }
  const cM = path.match(/^\/customers\/(\d+)$/);
  if (cM && m === "GET") {
    if (!mgr) return err("Só a gerência", 403);
    const c = await db.prepare(`${CUST_STATS} WHERE c.id=? GROUP BY c.id`).bind(+cM[1]).first();
    if (!c) return err("Cliente não encontrado", 404);
    const sales = await saleDetail(db, "s.customer_id=?", [c.id]);
    return json({ customer: c, sales: sales.reverse() });
  }
  const CF = ["name", "birthday", "ring_size", "wrist_size", "instagram", "source", "notes"];
  if (path === "/customers" && m === "POST") {
    const ph = normPhone(body.phone);
    if (!ph) return err("Telefone inválido");
    const ex = await db.prepare(`SELECT id FROM customers WHERE phone=?`).bind(ph).first();
    if (ex) return err("Já existe um cliente com esse telefone");
    const r = await db.prepare(`INSERT INTO customers(phone,${CF.join(",")},created,updated) VALUES(?,${CF.map(() => "?").join(",")},?,?)`).bind(ph, ...CF.map(k => String(body[k] || "").slice(0, 300)), today(), Date.now()).run();
    return json({ ok: true, id: r.meta.last_row_id });
  }
  if (cM && m === "DELETE") {
    if (!mgr) return err("Só a gerência", 403);
    const id = +cM[1];
    // As vendas ficam no histórico, só deixam de estar ligadas ao cliente (0 = não voltar a criar a partir da venda)
    await db.batch([db.prepare(`UPDATE sales SET customer_id=0 WHERE customer_id=?`).bind(id), db.prepare(`DELETE FROM campaign_sends WHERE customer_id=?`).bind(id), db.prepare(`DELETE FROM customers WHERE id=?`).bind(id)]);
    return json({ ok: true });
  }
  if (cM && m === "PUT") {
    if (!mgr) return err("Só a gerência", 403);
    const sets = [], b = [];
    CF.forEach(k => { if (body[k] != null) { sets.push(`${k}=?`); b.push(String(body[k]).slice(0, 300)); } });
    if (body.phone != null) { const ph = normPhone(body.phone); if (!ph) return err("Telefone inválido"); sets.push("phone=?"); b.push(ph); }
    if (!sets.length) return err("Nada para alterar");
    try { await db.prepare(`UPDATE customers SET ${sets.join(",")}, updated=? WHERE id=?`).bind(...b, Date.now(), +cM[1]).run(); }
    catch (e) { return err("Já existe um cliente com esse telefone"); }
    return json({ ok: true });
  }

  // Anúncios Meta (Marketing API). Segredos no Cloudflare: META_TOKEN, META_ACT
  if (path === "/ads" && m === "GET") {
    if (!mgr) return err("Só a gerência", 403);
    const month = /^\d{4}-\d{2}$/.test(url.searchParams.get("month") || "") ? url.searchParams.get("month") : today().slice(0, 7);
    const since = month + "-01";
    const endD = new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7), 0)).toISOString().slice(0, 10);
    const until = endD < today() ? endD : today();
    // Vendas da loja vindas de anúncios (origem escolhida no POS)
    const pos = await db.prepare(`SELECT COUNT(*) n, COALESCE(SUM(subtotal),0) revenue FROM sales WHERE void=0 AND (source IN ('Instagram','Facebook') OR source LIKE 'Anúncio%') AND day BETWEEN ? AND ?`).bind(since, until).first();
    const rate = +((await db.prepare(`SELECT v FROM settings WHERE k='usd_rate'`).first()) || {}).v || 64;
    if (!env.META_TOKEN || !env.META_ACT) return json({ month, configured: false, pos, rate });
    const key = `ads:${month}`;
    const cached = await db.prepare(`SELECT v FROM settings WHERE k=?`).bind(key).first();
    if (cached && !url.searchParams.get("fresh")) { const c = JSON.parse(cached.v); if (Date.now() - c.ts < 30 * 60e3) return json({ ...c.data, pos, rate, cached: true }); }
    const act = String(env.META_ACT).replace(/^act_/, "");
    const G = "https://graph.facebook.com/v26.0";
    const tr = encodeURIComponent(JSON.stringify({ since, until }));
    const fields = "campaign_id,campaign_name,spend,impressions,reach,clicks,actions,cost_per_action_type";
    try {
      const [accR, campR, totR] = await Promise.all([
        fetch(`${G}/act_${act}?fields=name,currency&access_token=${env.META_TOKEN}`),
        fetch(`${G}/act_${act}/insights?level=campaign&fields=${fields}&time_range=${tr}&limit=200&access_token=${env.META_TOKEN}`),
        fetch(`${G}/act_${act}/insights?fields=spend,impressions,reach,clicks,actions&time_range=${tr}&access_token=${env.META_TOKEN}`),
      ]);
      const acc = await accR.json(), camp = await campR.json(), tot = await totR.json();
      const e = acc.error || camp.error || tot.error;
      if (e) return json({ month, configured: true, error: e.message || "Erro Meta", pos, rate });
      const act_ = (arr, t) => +((arr || []).find(a => a.action_type === t) || {}).value || 0;
      const MSG = "onsite_conversion.messaging_conversation_started_7d", FIRST = "onsite_conversion.messaging_first_reply";
      const pick = r => ({ spend: +r.spend || 0, impressions: +r.impressions || 0, reach: +r.reach || 0, clicks: +r.clicks || 0, conversations: act_(r.actions, MSG), new_contacts: act_(r.actions, FIRST) });
      const data = { month, since, until, configured: true, account: acc.name, currency: acc.currency, total: pick((tot.data || [])[0] || {}),
        campaigns: (camp.data || []).map(r => ({ id: r.campaign_id, name: r.campaign_name, ...pick(r) })).sort((a, b) => b.spend - a.spend) };
      await db.prepare(`INSERT INTO settings(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v`).bind(key, JSON.stringify({ ts: Date.now(), data })).run();
      return json({ ...data, pos, rate });
    } catch (e) { return json({ month, configured: true, error: "Não consegui ligar ao Meta: " + e.message, pos, rate }); }
  }

  // Campanhas
  if (path === "/campaigns/active" && m === "GET") {
    const d = today();
    const rows = (await db.prepare(`SELECT id,name,type FROM campaigns WHERE active=1 AND (start IS NULL OR start='' OR start<=?) AND (end IS NULL OR end='' OR end>=?) ORDER BY id DESC`).bind(d, d).all()).results;
    return json({ rows });
  }
  if (path === "/campaigns" && m === "GET") {
    if (!mgr) return err("Só a gerência", 403);
    const rows = (await db.prepare(`SELECT c.*,
        (SELECT COUNT(*) FROM sales s WHERE s.campaign_id=c.id AND s.void=0) n,
        (SELECT COALESCE(SUM(subtotal),0) FROM sales s WHERE s.campaign_id=c.id AND s.void=0) revenue,
        (SELECT COUNT(*) FROM sales s WHERE s.campaign_id=c.id AND s.void=0 AND s.customer_id IS NOT NULL AND s.customer_id>0 AND NOT EXISTS (SELECT 1 FROM sales p WHERE p.customer_id=s.customer_id AND p.void=0 AND p.id<s.id)) new_customers,
        (SELECT COUNT(*) FROM campaign_sends w WHERE w.campaign_id=c.id) sent,
        (SELECT COUNT(DISTINCT w.customer_id) FROM campaign_sends w JOIN sales s ON s.customer_id=w.customer_id AND s.void=0 AND s.ts>w.ts AND s.ts<w.ts+14*86400000 WHERE w.campaign_id=c.id) bought_after
      FROM campaigns c ORDER BY c.active DESC, c.id DESC`).all()).results;
    const src = (await db.prepare(`SELECT COALESCE(NULLIF(source,''),'Sem informação') source, COUNT(*) n, SUM(subtotal) revenue FROM sales WHERE void=0 AND campaign_id IS NULL AND day>=? GROUP BY 1 ORDER BY revenue DESC`).bind(new Date(Date.now() + 7200e3 - 30 * 864e5).toISOString().slice(0, 10)).all()).results;
    return json({ rows, sources30: src });
  }
  const CAF = ["name", "type", "start", "end", "message", "notes"];
  if (path === "/campaigns" && m === "POST") {
    if (!mgr) return err("Só a gerência", 403);
    if (!String(body.name || "").trim()) return err("Dá um nome à campanha");
    const r = await db.prepare(`INSERT INTO campaigns(${CAF.join(",")},cost,active,created) VALUES(${CAF.map(() => "?").join(",")},?,1,?)`).bind(...CAF.map(k => String(body[k] || "").slice(0, 1000)), Math.round(+body.cost || 0), today()).run();
    return json({ ok: true, id: r.meta.last_row_id });
  }
  const caM = path.match(/^\/campaigns\/(\d+)$/);
  if (caM && m === "PUT") {
    if (!mgr) return err("Só a gerência", 403);
    const sets = [], b = [];
    CAF.forEach(k => { if (body[k] != null) { sets.push(`${k}=?`); b.push(String(body[k]).slice(0, 1000)); } });
    if (body.cost != null) { sets.push("cost=?"); b.push(Math.round(+body.cost || 0)); }
    if (body.active != null) { sets.push("active=?"); b.push(body.active ? 1 : 0); }
    if (!sets.length) return err("Nada para alterar");
    await db.prepare(`UPDATE campaigns SET ${sets.join(",")} WHERE id=?`).bind(...b, +caM[1]).run();
    return json({ ok: true });
  }
  const audM = path.match(/^\/campaigns\/(\d+)\/audience$/);
  if (audM && m === "GET") {
    if (!mgr) return err("Só a gerência", 403);
    const seg = url.searchParams.get("seg") || "all", cid = +audM[1];
    let having = "", where = "WHERE c.phone<>''", b = [];
    if (seg === "vip") { having = "HAVING total>=?"; b.push(+url.searchParams.get("min") || 5000); }
    else if (seg === "inactive") { having = "HAVING last IS NOT NULL AND last<?"; b.push(Date.now() - (+url.searchParams.get("days") || 60) * 864e5); }
    else if (seg === "nobuy") { having = "HAVING n=0"; }
    else if (seg === "bday") { where += " AND substr(c.birthday,6,2)=?"; b.unshift(today().slice(5, 7)); }
    else if (seg === "bought") {
      const ids = (url.searchParams.get("ids") || "").split(",").filter(Boolean).slice(0, 200);
      if (!ids.length) return json({ rows: [] });
      where += ` AND c.id IN (SELECT s.customer_id FROM sales s JOIN sale_items i ON i.sale_id=s.id WHERE s.void=0 AND i.product_id IN (${ids.map(() => "?").join(",")}))`;
      b = ids.concat(b);
    }
    const rows = (await db.prepare(`SELECT c.id,c.name,c.phone, COUNT(s.id) n, COALESCE(SUM(s.subtotal),0) total, MAX(s.ts) last, (SELECT ts FROM campaign_sends w WHERE w.campaign_id=${cid} AND w.customer_id=c.id) sent_ts FROM customers c LEFT JOIN sales s ON s.customer_id=c.id AND s.void=0 ${where} GROUP BY c.id ${having} ORDER BY c.name COLLATE NOCASE LIMIT 1000`).bind(...b).all()).results;
    return json({ rows });
  }
  const sentM = path.match(/^\/campaigns\/(\d+)\/sent$/);
  if (sentM && m === "POST") {
    if (!mgr) return err("Só a gerência", 403);
    await db.prepare(`INSERT INTO campaign_sends(campaign_id,customer_id,ts,user_id) VALUES(?,?,?,?) ON CONFLICT DO NOTHING`).bind(+sentM[1], +body.customer_id, Date.now(), user.id).run();
    return json({ ok: true });
  }

  // Gastos mensais (Giving)
  async function metaSpend(mo) {
    if (!env.META_TOKEN || !env.META_ACT) return null;
    const key = `adspend:${mo}`;
    const c = await db.prepare(`SELECT v FROM settings WHERE k=?`).bind(key).first();
    if (c) { const x = JSON.parse(c.v); if (Date.now() - x.ts < 6 * 3600e3) return x.data; }
    try {
      const act = String(env.META_ACT).replace(/^act_/, ""), G = "https://graph.facebook.com/v26.0";
      const endD = new Date(Date.UTC(+mo.slice(0, 4), +mo.slice(5, 7), 0)).toISOString().slice(0, 10);
      const tr = encodeURIComponent(JSON.stringify({ since: mo + "-01", until: endD < today() ? endD : today() }));
      const [acc, ins] = await Promise.all([fetch(`${G}/act_${act}?fields=currency&access_token=${env.META_TOKEN}`).then(r => r.json()), fetch(`${G}/act_${act}/insights?fields=spend&time_range=${tr}&access_token=${env.META_TOKEN}`).then(r => r.json())]);
      if (acc.error || ins.error) return { error: (acc.error || ins.error).message };
      const spend = +(((ins.data || [])[0] || {}).spend || 0);
      const rate = +((await db.prepare(`SELECT v FROM settings WHERE k='usd_rate'`).first()) || {}).v || 64;
      const data = { spend, currency: acc.currency, mt: Math.round(acc.currency === "MZN" ? spend : spend * rate), rate };
      await db.prepare(`INSERT INTO settings(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v`).bind(key, JSON.stringify({ ts: Date.now(), data })).run();
      return data;
    } catch (e) { return { error: e.message }; }
  }
  const monthRange = mo => { const end = new Date(Date.UTC(+mo.slice(0, 4), +mo.slice(5, 7), 0)).toISOString().slice(0, 10); return [mo + "-01", end]; };
  if (path === "/giving" && m === "GET") {
    if (!mgr) return err("Só a gerência", 403);
    const mo = /^\d{4}-\d{2}$/.test(url.searchParams.get("month") || "") ? url.searchParams.get("month") : today().slice(0, 7);
    await ensureLogSeed();
    if (!(await db.prepare(`SELECT v FROM settings WHERE k='giving_seeded_nov26'`).first())) {
      const st = GIVING_SEED.map(r => db.prepare(`INSERT INTO giving(day,description,category,amount,method,paid_by,notes,recurring,status,user_id,ts) VALUES(?,?,?,?,?,?,?,?,?,?,?)`).bind(r.day, r.description, r.category, r.amount, r.method || "", r.paid_by || "", r.notes || "", r.recurring, r.status, user.id, Date.now()));
      st.push(db.prepare(`INSERT INTO settings(k,v) VALUES('giving_seeded_nov26','1') ON CONFLICT(k) DO NOTHING`));
      await db.batch(st);
    }
    const [a, b] = monthRange(mo);
    const rows = (await db.prepare(`SELECT g.id,g.day,g.description,g.category,g.amount,g.method,g.paid_by,g.notes,g.recurring,g.has_receipt,g.status, u.name AS by_name FROM giving g LEFT JOIN users u ON u.id=g.user_id WHERE g.day BETWEEN ? AND ? ORDER BY g.day DESC, g.id DESC`).bind(a, b).all()).results;
    const till = (await db.prepare(`SELECT e.id,e.day,e.type,e.amount,e.notes, u.name AS by_name FROM expenses e LEFT JOIN users u ON u.id=e.user_id WHERE e.day BETWEEN ? AND ? ORDER BY e.day DESC`).bind(a, b).all()).results;
    const sales = await db.prepare(`SELECT COUNT(*) n, COALESCE(SUM(subtotal),0) products, COALESCE(SUM(delivery),0) delivery FROM sales WHERE void=0 AND day BETWEEN ? AND ?`).bind(a, b).first();
    const comm = (await db.prepare(`SELECT u.name, u.commission pct, SUM(s.subtotal) total FROM sales s JOIN users u ON u.id=s.user_id WHERE s.void=0 AND s.day BETWEEN ? AND ? AND u.commission>0 GROUP BY u.id`).bind(a, b).all()).results;
    // Logística: pagamento da encomenda conta no mês da encomenda; levantamento no mês da chegada
    const logOrders = (await db.prepare(`SELECT id,name,order_day day,mzn amount,via,brand,pay_method method FROM logistics WHERE mzn>0 AND order_day BETWEEN ? AND ? ORDER BY order_day DESC`).bind(a, b).all()).results;
    const logPickups = (await db.prepare(`SELECT id,name,COALESCE(NULLIF(arrival_day,''),order_day) day,pickup amount,via,brand,pickup_method method FROM logistics WHERE pickup>0 AND COALESCE(NULLIF(arrival_day,''),order_day) BETWEEN ? AND ? ORDER BY day DESC`).bind(a, b).all()).results;
    const meta = await metaSpend(mo);
    return json({ month: mo, rows, till, logOrders, logPickups, meta, sales, commissions: comm.map(c => ({ ...c, value: Math.round(c.total * c.pct / 100) })) });
  }
  const GF = ["day", "description", "category", "method", "paid_by", "notes"];
  async function saveReceipt(id, data) {
    if (!data) return;
    if (!/^data:image\/(jpeg|png|webp);base64,/.test(data) || data.length > 1500000) throw new Error("Foto inválida ou demasiado grande");
    await db.prepare(`INSERT INTO receipts(giving_id,data) VALUES(?,?) ON CONFLICT(giving_id) DO UPDATE SET data=excluded.data`).bind(id, data).run();
    await db.prepare(`UPDATE giving SET has_receipt=1 WHERE id=?`).bind(id).run();
  }
  if (path === "/giving" && m === "POST") {
    if (!mgr) return err("Só a gerência", 403);
    const amount = Math.round(+body.amount || 0);
    const status = body.status === "Por pagar" ? "Por pagar" : "Pago";
    if (!(amount > 0) && status === "Pago") return err("Escreve o valor pago");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(body.day || "")) return err("Data inválida");
    const r = await db.prepare(`INSERT INTO giving(${GF.join(",")},amount,recurring,status,user_id,ts) VALUES(${GF.map(() => "?").join(",")},?,?,?,?,?)`).bind(...GF.map(k => String(body[k] || "").slice(0, 300)), amount, body.recurring ? 1 : 0, status, user.id, Date.now()).run();
    try { await saveReceipt(r.meta.last_row_id, body.receipt); } catch (e) { return err(e.message); }
    return json({ ok: true, id: r.meta.last_row_id });
  }
  if (path === "/giving/copy" && m === "POST") {
    if (!mgr) return err("Só a gerência", 403);
    const to = /^\d{4}-\d{2}$/.test(body.to || "") ? body.to : today().slice(0, 7);
    const prev = new Date(Date.UTC(+to.slice(0, 4), +to.slice(5, 7) - 2, 1)).toISOString().slice(0, 7);
    const [pa, pb] = monthRange(prev), [ta, tb] = monthRange(to);
    const rec = (await db.prepare(`SELECT * FROM giving WHERE recurring=1 AND day BETWEEN ? AND ?`).bind(pa, pb).all()).results;
    let n = 0;
    for (const g of rec) {
      const ex = await db.prepare(`SELECT id FROM giving WHERE day BETWEEN ? AND ? AND description=? AND category=?`).bind(ta, tb, g.description, g.category).first();
      if (ex) continue;
      const d = to + g.day.slice(7); const day = d > tb ? tb : d;
      await db.prepare(`INSERT INTO giving(day,description,category,amount,method,paid_by,notes,recurring,status,user_id,ts) VALUES(?,?,?,?,?,?,?,1,'Por pagar',?,?)`).bind(to + "-01", g.description, g.category, g.amount, g.method, g.paid_by, "", user.id, Date.now()).run();
      n++;
    }
    return json({ ok: true, n, from: prev });
  }
  const gM = path.match(/^\/giving\/(\d+)$/);
  if (gM && m === "PUT") {
    if (!mgr) return err("Só a gerência", 403);
    const sets = [], b = [];
    GF.forEach(k => { if (body[k] != null) { sets.push(`${k}=?`); b.push(String(body[k]).slice(0, 300)); } });
    if (body.status != null) { sets.push("status=?"); b.push(body.status === "Por pagar" ? "Por pagar" : "Pago"); }
    if (body.amount != null) { const a = Math.round(+body.amount || 0); if (!(a > 0) && body.status !== "Por pagar") return err("Escreve o valor pago"); sets.push("amount=?"); b.push(a); }
    if (body.recurring != null) { sets.push("recurring=?"); b.push(body.recurring ? 1 : 0); }
    if (sets.length) await db.prepare(`UPDATE giving SET ${sets.join(",")} WHERE id=?`).bind(...b, +gM[1]).run();
    try { await saveReceipt(+gM[1], body.receipt); } catch (e) { return err(e.message); }
    return json({ ok: true });
  }
  if (gM && m === "DELETE") {
    if (!mgr) return err("Só a gerência", 403);
    await db.batch([db.prepare(`DELETE FROM receipts WHERE giving_id=?`).bind(+gM[1]), db.prepare(`DELETE FROM giving WHERE id=?`).bind(+gM[1])]);
    return json({ ok: true });
  }
  const grM = path.match(/^\/giving\/(\d+)\/receipt$/);
  if (grM && m === "GET") {
    if (!mgr) return err("Só a gerência", 403);
    const r = await db.prepare(`SELECT data FROM receipts WHERE giving_id=?`).bind(+grM[1]).first();
    if (!r) return err("Sem recibo", 404);
    return json({ data: r.data });
  }

  async function ensureLogSeed() {
    if (await db.prepare(`SELECT v FROM settings WHERE k='logistics_seeded'`).first()) return;
    const n = await db.prepare(`SELECT COUNT(*) n FROM logistics`).first();
    if (!n.n) {
      const st = LOG_SEED.map(r => db.prepare(`INSERT INTO logistics(name,order_day,arrival_day,status,via,usd,mzn,pickup,brand,ts) VALUES(?,?,?,?,?,?,?,?,?,?)`).bind(r.name, r.order_day, r.arrival_day || "", r.status, r.via, r.usd, r.mzn, r.pickup, r.brand || "", Date.now()));
      for (let i = 0; i < st.length; i += 50) await db.batch(st.slice(i, i + 50));
    }
    await db.prepare(`INSERT INTO settings(k,v) VALUES('logistics_seeded','1') ON CONFLICT(k) DO NOTHING`).run();
  }
  // Logística (encomendas da China)
  if (path.startsWith("/logistics") && !mgr) return err("Só a gerência", 403);
  if (path === "/logistics" && m === "GET") {
    await ensureLogSeed();
    const mig = (await db.prepare(`SELECT id,supplier FROM logistics WHERE supplier LIKE 'http%' AND (supplier_url IS NULL OR supplier_url='')`).all()).results;
    for (const r of mig) { let nm = ""; try { const h = new URL(r.supplier).hostname.replace(/^www\./, "").split("."); nm = h.length > 2 ? h[0] + " · " + h[1] : h[0]; } catch (e) {} await db.prepare(`UPDATE logistics SET supplier=?, supplier_url=? WHERE id=?`).bind(nm, r.supplier, r.id).run(); }
    const rows = (await db.prepare(`SELECT id,name,order_day,arrival_day,status,via,usd,zar,mzn,pickup,supplier,supplier_url,brand,tracking,notes,has_file,has_invoice,pay_method,pickup_method,parent_id FROM logistics ORDER BY order_day DESC, id DESC`).all()).results;
    return json({ rows });
  }
  const LF = ["name", "order_day", "arrival_day", "status", "via", "supplier", "supplier_url", "brand", "tracking", "notes", "pay_method", "pickup_method"];
  const numOrNull = v => v === "" || v == null ? null : +String(v).replace(",", ".");
  async function saveLogFile(id, data) {
    if (!data) return;
    if (!/^data:image\/(jpeg|png|webp);base64,/.test(data) || data.length > 1500000) throw new Error("Foto inválida ou demasiado grande");
    await db.prepare(`INSERT INTO logistics_files(log_id,data) VALUES(?,?) ON CONFLICT(log_id) DO UPDATE SET data=excluded.data`).bind(id, data).run();
    await db.prepare(`UPDATE logistics SET has_file=1 WHERE id=?`).bind(id).run();
  }
  // Fatura do fornecedor (PDF ou imagem, com os preços originais) — guardada à parte da foto
  async function saveLogInvoice(id, data, name) {
    if (!data) return;
    if (!/^data:(application\/pdf|image\/(jpeg|png|webp));base64,/.test(data) || data.length > 1900000) throw new Error("Fatura inválida ou demasiado grande (máx. ~1,4 MB)");
    await db.batch([db.prepare(`INSERT INTO logistics_invoices(log_id,data,name) VALUES(?,?,?) ON CONFLICT(log_id) DO UPDATE SET data=excluded.data, name=excluded.name`).bind(id, data, String(name || "").slice(0, 120)), db.prepare(`UPDATE logistics SET has_invoice=1 WHERE id=?`).bind(id)]);
  }
  if (path === "/logistics" && m === "POST") {
    if (!String(body.name || "").trim()) return err("Escreve o nome da encomenda");
    const r = await db.prepare(`INSERT INTO logistics(${LF.join(",")},usd,zar,mzn,pickup,user_id,ts) VALUES(${LF.map(() => "?").join(",")},?,?,?,?,?,?)`).bind(...LF.map(k => String(body[k] || "").slice(0, 300)), numOrNull(body.usd), numOrNull(body.zar), body.mzn === "" || body.mzn == null ? null : Math.round(+body.mzn), body.pickup === "" || body.pickup == null ? null : Math.round(+body.pickup), user.id, Date.now()).run();
    if (body.parent_id) await db.prepare(`UPDATE logistics SET parent_id=? WHERE id=? AND ?<>id`).bind(+body.parent_id, r.meta.last_row_id, +body.parent_id).run();
    try { await saveLogFile(r.meta.last_row_id, body.file); await saveLogInvoice(r.meta.last_row_id, body.invoice, body.invoice_name); } catch (e) { return err(e.message); }
    return json({ ok: true, id: r.meta.last_row_id });
  }
  const lM = path.match(/^\/logistics\/(\d+)$/);
  if (lM && m === "PUT") {
    const sets = [], b = [];
    LF.forEach(k => { if (body[k] != null) { sets.push(`${k}=?`); b.push(String(body[k]).slice(0, 300)); } });
    if (body.usd !== undefined) { sets.push("usd=?"); b.push(numOrNull(body.usd)); }
    if (body.zar !== undefined) { sets.push("zar=?"); b.push(numOrNull(body.zar)); }
    // pagamento do mesmo envio (ex.: 50% + 50%): liga a outra encomenda; o levantamento fica só na principal
    if (body.parent_id !== undefined) { const pid = body.parent_id ? +body.parent_id : null; if (pid === +lM[1]) return err("Uma encomenda não pode ser parte dela própria"); sets.push("parent_id=?"); b.push(pid); }
    ["mzn", "pickup"].forEach(k => { if (body[k] !== undefined) { sets.push(`${k}=?`); b.push(body[k] === "" || body[k] == null ? null : Math.round(+body[k])); } });
    if (sets.length) await db.prepare(`UPDATE logistics SET ${sets.join(",")} WHERE id=?`).bind(...b, +lM[1]).run();
    try { await saveLogFile(+lM[1], body.file); await saveLogInvoice(+lM[1], body.invoice, body.invoice_name); } catch (e) { return err(e.message); }
    return json({ ok: true });
  }
  if (lM && m === "DELETE") {
    await db.batch([db.prepare(`DELETE FROM logistics_files WHERE log_id=?`).bind(+lM[1]), db.prepare(`DELETE FROM logistics_invoices WHERE log_id=?`).bind(+lM[1]), db.prepare(`UPDATE logistics SET parent_id=NULL WHERE parent_id=?`).bind(+lM[1]), db.prepare(`DELETE FROM logistics WHERE id=?`).bind(+lM[1])]);
    return json({ ok: true });
  }
  const lfM = path.match(/^\/logistics\/(\d+)\/file$/);
  if (lfM && m === "GET") {
    const r = await db.prepare(`SELECT data FROM logistics_files WHERE log_id=?`).bind(+lfM[1]).first();
    if (!r) return err("Sem anexo", 404);
    return json({ data: r.data });
  }
  const liM = path.match(/^\/logistics\/(\d+)\/invoice$/);
  if (liM && m === "GET") {
    const r = await db.prepare(`SELECT data, name FROM logistics_invoices WHERE log_id=?`).bind(+liM[1]).first();
    if (!r) return err("Sem fatura", 404);
    return json({ data: r.data, name: r.name });
  }

  // Preços: peças do fornecedor (custo, peso, frete) e de que peças é feito cada produto do POS — só gerência, nunca vendedores
  if (path.startsWith("/costs") && !mgr) return err("Só a gerência", 403);
  const numN = v => v === "" || v == null || !isFinite(+String(v).replace(",", ".")) ? null : +String(v).replace(",", ".");
  const PCUR = ["CNY", "USD", "ZAR", "EUR", "MZN"];
  if (path === "/costs" && m === "GET") {
    if (!(await db.prepare(`SELECT v FROM settings WHERE k='parts_seeded'`).first())) {
      const st = PART_SEED.map(([sku, name, cat, sup, unit, w]) => db.prepare(`INSERT INTO cost_parts(sku,name,cat,supplier,unit,cur,weight,ts) VALUES(?,?,?,?,?,'CNY',?,?) ON CONFLICT(sku) DO NOTHING`).bind(sku, name, cat, sup, unit, w, Date.now()))
        .concat(RECIPE_SEED.map(([p, c, k]) => db.prepare(`INSERT INTO product_recipe(product_id,cor,sku,qty) VALUES(?,?,?,1) ON CONFLICT DO NOTHING`).bind(p, c, k)))
        .concat([["cny_rate", "9.57"], ["freight_kg", "1900"], ["iva", "0"]].map(([k, v]) => db.prepare(`INSERT INTO settings(k,v) VALUES(?,?) ON CONFLICT(k) DO NOTHING`).bind(k, v)),
          [db.prepare(`INSERT INTO settings(k,v) VALUES('parts_seeded','1') ON CONFLICT(k) DO NOTHING`)]);
      await db.batch(st);
    }
    if (!(await db.prepare(`SELECT v FROM settings WHERE k='sets_seeded'`).first())) {
      const now = Date.now();
      await db.batch(SET_SEED.map(([c, n, pr]) => db.prepare(`INSERT INTO cost_sets(code,name,price,ts) VALUES(?,?,?,?) ON CONFLICT(code) DO NOTHING`).bind(c, n, pr, now))
        .concat(SET_SEED.flatMap(([c, , , items]) => items.map(k => db.prepare(`INSERT INTO product_recipe(product_id,cor,sku,qty) VALUES(?,'-',?,1) ON CONFLICT DO NOTHING`).bind("set:" + c, k))),
          [["sale_pct", "0.03"], ["sale_fixed", "0"], ["sets_seeded", "1"]].map(([k, v]) => db.prepare(`INSERT INTO settings(k,v) VALUES(?,?) ON CONFLICT(k) DO NOTHING`).bind(k, v))));
    }
    // vendas dos últimos 90 dias por produto e cor (para média por mês)
    const since = mzDay(Date.now() - 90 * 864e5);
    if (!(await db.prepare(`SELECT v FROM settings WHERE k='hist_seeded'`).first())) {
      // ponto de partida do histórico: o custo de cada peça hoje (vindo da folha) + as cotações da folha (15/11/2026)
      const now = Date.now(), d0 = today();
      await db.batch([db.prepare(`INSERT INTO cost_history(sku,day,kind,unit,cur,ts) SELECT sku,?,'Inicial',unit,cur,? FROM cost_parts WHERE unit IS NOT NULL`).bind(d0, now)]
        .concat(["CONJ-CRUZ-DUPLO-DOU", "CONJ-CRUZ-DUPLO-PRA"].map(c => db.prepare(`INSERT INTO cost_history(sku,day,kind,unit,cur,supplier,moq,notes,ts) VALUES(?,'2026-11-15','Cotação',2.83,'USD','Guangzhou Olivia Jewelry Co., Ltd.',30,'Da folha: conjunto completo, 18 g',?)`).bind(c, now)),
          [db.prepare(`INSERT INTO settings(k,v) VALUES('hist_seeded','1') ON CONFLICT(k) DO NOTHING`)]));
    }
    const [pR, rR, oR, sR, vR, fR, kR, hR] = await db.batch([db.prepare(`SELECT * FROM cost_parts ORDER BY cat, sku`), db.prepare(`SELECT * FROM product_recipe ORDER BY product_id, cor, sku`), db.prepare(`SELECT * FROM product_costs`),
      db.prepare(`SELECT * FROM cost_sets ORDER BY code`),
      db.prepare(`SELECT i.product_id, i.cor, SUM(i.qty) q, SUM(i.qty*i.unit_price) v FROM sale_items i JOIN sales s ON s.id=i.sale_id WHERE s.void=0 AND s.day>=? AND i.product_id<>'hist' GROUP BY i.product_id, i.cor`).bind(since),
      db.prepare(`SELECT MIN(s.day) d FROM sales s JOIN sale_items i ON i.sale_id=s.id WHERE s.void=0 AND s.day>=? AND i.product_id<>'hist'`).bind(since),
      db.prepare(`SELECT * FROM product_pack`), db.prepare(`SELECT * FROM cost_history ORDER BY day, id`)]);
    // média por mês: vendas registadas no POS (o histórico importado não tem produto, só texto) a dividir pelos dias desde a primeira venda na janela
    const days = fR.results[0] && fR.results[0].d ? Math.max(7, Math.round((Date.parse(today()) - Date.parse(fR.results[0].d)) / 864e5) + 1) : 90;
    return json({ parts: pR.results, recipes: rR.results, old: oR.results, sets: sR.results, sales: vR.results, days, packs: kR.results, hist: hR.results });
  }
  const cpM = path.match(/^\/costs\/parts\/([\w.-]+)$/);
  if (cpM && m === "PUT") {
    const sku = cpM[1].toUpperCase().slice(0, 40), b = body || {};
    if (!String(b.name || "").trim()) return err("Escreve o nome da peça");
    const was = await db.prepare(`SELECT unit,cur FROM cost_parts WHERE sku=?`).bind(sku).first(), nu = numN(b.unit), nc = PCUR.includes(b.cur) ? b.cur : "CNY";
    if (nu != null && !b.no_hist && (!was || was.unit !== nu || was.cur !== nc))
      await db.prepare(`INSERT INTO cost_history(sku,day,kind,unit,cur,ts,user_id) VALUES(?,?,?,?,?,?,?)`).bind(sku, today(), was && was.unit != null ? "Alteração" : "Inicial", nu, nc, Date.now(), user.id).run();
    await db.prepare(`INSERT INTO cost_parts(sku,name,cat,supplier,link,unit,cur,weight,weight_est,pack,other,notes,ts) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(sku) DO UPDATE SET name=excluded.name,cat=excluded.cat,supplier=excluded.supplier,link=excluded.link,unit=excluded.unit,cur=excluded.cur,weight=excluded.weight,weight_est=excluded.weight_est,pack=excluded.pack,other=excluded.other,notes=excluded.notes,ts=excluded.ts`)
      .bind(sku, String(b.name).trim().slice(0, 120), String(b.cat || "").slice(0, 60), String(b.supplier || "").slice(0, 120), String(b.link || "").slice(0, 300), numN(b.unit), PCUR.includes(b.cur) ? b.cur : "CNY", numN(b.weight), b.weight_est ? 1 : 0, numN(b.pack), numN(b.other), String(b.notes || "").slice(0, 300), Date.now()).run();
    return json({ ok: true, sku });
  }
  if (cpM && m === "DELETE") {
    await db.batch([db.prepare(`DELETE FROM product_recipe WHERE sku=?`).bind(cpM[1]), db.prepare(`DELETE FROM cost_parts WHERE sku=?`).bind(cpM[1])]);
    return json({ ok: true });
  }
  const crM = path.match(/^\/costs\/recipe\/([\w-]+)\/([\w-]+)$/);
  if (crM && m === "PUT") {
    const items = (Array.isArray(body.items) ? body.items : []).filter(i => i && i.sku && numN(i.qty) > 0).slice(0, 10);
    await db.batch([db.prepare(`DELETE FROM product_recipe WHERE product_id=? AND cor=?`).bind(crM[1], crM[2])]
      .concat(items.map(i => db.prepare(`INSERT INTO product_recipe(product_id,cor,sku,qty) VALUES(?,?,?,?) ON CONFLICT DO NOTHING`).bind(crM[1], crM[2], String(i.sku).slice(0, 40), numN(i.qty)))));
    return json({ ok: true });
  }

  // embalagem de cada produto/cor (ou conjunto: product_id 'set:CODE', cor '-'); vazio = usa a embalagem padrão
  if (path === "/costs/pack" && m === "PUT") {
    const b = body || {}, pid = String(b.product_id || "").slice(0, 60), cor = String(b.cor || "-").slice(0, 10), v = numN(b.pack);
    if (!pid) return err("Falta o produto");
    if (v == null) await db.prepare(`DELETE FROM product_pack WHERE product_id=? AND cor=?`).bind(pid, cor).run();
    else await db.prepare(`INSERT INTO product_pack(product_id,cor,pack) VALUES(?,?,?) ON CONFLICT(product_id,cor) DO UPDATE SET pack=excluded.pack`).bind(pid, cor, v).run();
    return json({ ok: true });
  }
  // histórico de preços do fornecedor (compras e cotações) por peça ou conjunto
  if (path === "/costs/hist" && m === "POST") {
    const b = body || {}, sku = String(b.sku || "").toUpperCase().slice(0, 40), u = numN(b.unit), kind = ["Encomenda", "Cotação"].includes(b.kind) ? b.kind : "Encomenda";
    if (!sku || u == null) return err("Falta o preço");
    const day = /^\d{4}-\d{2}-\d{2}$/.test(b.day || "") ? b.day : today(), cur = PCUR.includes(b.cur) ? b.cur : "CNY";
    const st = [db.prepare(`INSERT INTO cost_history(sku,day,kind,unit,cur,log_id,supplier,moq,notes,ts,user_id) VALUES(?,?,?,?,?,?,?,?,?,?,?)`)
      .bind(sku, day, kind, u, cur, numN(b.log_id), String(b.supplier || "").slice(0, 120), numN(b.moq), String(b.notes || "").slice(0, 300), Date.now(), user.id)];
    if (b.apply) st.push(db.prepare(`UPDATE cost_parts SET unit=?, cur=?, ts=? WHERE sku=?`).bind(u, cur, Date.now(), sku));
    await db.batch(st);
    return json({ ok: true });
  }
  const chM = path.match(/^\/costs\/hist\/(\d+)$/);
  if (chM && m === "DELETE") { await db.prepare(`DELETE FROM cost_history WHERE id=?`).bind(+chM[1]).run(); return json({ ok: true }); }
  const csM = path.match(/^\/costs\/sets\/([\w.-]+)$/);
  if (csM && m === "PUT") {
    const code = csM[1].toUpperCase().slice(0, 40), b = body || {};
    if (!String(b.name || "").trim()) return err("Escreve o nome do conjunto");
    const items = (Array.isArray(b.items) ? b.items : []).filter(i => i && i.sku && numN(i.qty) > 0).slice(0, 10);
    if (items.length < 2) return err("Um conjunto tem pelo menos 2 peças");
    await db.batch([db.prepare(`INSERT INTO cost_sets(code,name,price,notes,ts) VALUES(?,?,?,?,?) ON CONFLICT(code) DO UPDATE SET name=excluded.name,price=excluded.price,notes=excluded.notes,ts=excluded.ts`)
      .bind(code, String(b.name).trim().slice(0, 120), numN(b.price), String(b.notes || "").slice(0, 300), Date.now()),
      db.prepare(`DELETE FROM product_recipe WHERE product_id=? AND cor='-'`).bind("set:" + code)]
      .concat(items.map(i => db.prepare(`INSERT INTO product_recipe(product_id,cor,sku,qty) VALUES(?,'-',?,?) ON CONFLICT DO NOTHING`).bind("set:" + code, String(i.sku).slice(0, 40), numN(i.qty)))));
    return json({ ok: true, code });
  }
  if (csM && m === "DELETE") {
    await db.batch([db.prepare(`DELETE FROM product_recipe WHERE product_id=?`).bind("set:" + csM[1]), db.prepare(`DELETE FROM product_pack WHERE product_id=?`).bind("set:" + csM[1]), db.prepare(`DELETE FROM cost_sets WHERE code=?`).bind(csM[1])]);
    return json({ ok: true });
  }

  // Cópia de segurança: todas as tabelas (sem PINs, sessões nem ficheiros pesados) — só o admin
  if (path === "/export" && m === "GET") {
    if (!admin) return err("Só o admin", 403);
    const T = { "Vendas": "SELECT s.*, u.name AS vendedor FROM sales s LEFT JOIN users u ON u.id=s.user_id ORDER BY s.id", "Artigos vendidos": "SELECT * FROM sale_items ORDER BY id",
      "Despesas": "SELECT * FROM expenses ORDER BY id", "Givings": "SELECT * FROM giving ORDER BY id", "Caixa": "SELECT * FROM cash_moves ORDER BY id", "Fechos": "SELECT * FROM day_close ORDER BY day",
      "Stock": "SELECT * FROM stock ORDER BY product_id,cor,size", "Movimentos stock": "SELECT * FROM stock_log ORDER BY id", "Logística": "SELECT * FROM logistics ORDER BY id",
      "Peças (custos)": "SELECT * FROM cost_parts ORDER BY sku", "Produtos = peças": "SELECT * FROM product_recipe ORDER BY product_id,cor,sku", "Conjuntos": "SELECT * FROM cost_sets ORDER BY code", "Embalagens": "SELECT * FROM product_pack ORDER BY product_id,cor", "Histórico de custos": "SELECT * FROM cost_history ORDER BY sku,day,id", "Clientes": "SELECT * FROM customers ORDER BY id",
      "Reservas": "SELECT * FROM reservations ORDER BY id", "Entregas": "SELECT * FROM deliveries ORDER BY id", "Avaliações": "SELECT * FROM reviews ORDER BY id", "Campanhas": "SELECT * FROM campaigns ORDER BY id",
      "Ponto": "SELECT * FROM shifts ORDER BY id", "Equipa": "SELECT id,name,role,commission,active,created FROM users ORDER BY id", "Configurações": "SELECT * FROM settings WHERE k NOT LIKE '%token%' AND k NOT LIKE '%secret%' AND k NOT LIKE '%key%' ORDER BY k" };
    const names = Object.keys(T), res = await db.batch(names.map(n => db.prepare(T[n])));
    const out = {}; names.forEach((n, i) => out[n] = res[i].results);
    return json({ exported: new Date().toISOString(), tables: out });
  }

  // Dispositivo da loja
  if (path === "/devices" && m === "GET") { if (!admin) return err("Só o admin", 403); return json({ rows: (await db.prepare(`SELECT substr(token,1,6) short,token,name,active,created FROM devices ORDER BY created DESC`).all()).results.map(r => ({ ...r, token: undefined })) }); }
  if (path === "/devices" && m === "POST") {
    if (!admin) return err("Só o admin pode autorizar dispositivos", 403);
    const token = [...crypto.getRandomValues(new Uint8Array(24))].map(x => x.toString(16).padStart(2, "0")).join("");
    await db.batch([db.prepare(`INSERT INTO devices(token,name,active,created,user_id) VALUES(?,?,1,?,?)`).bind(token, (body.name || "Tablet da loja").slice(0, 60), Date.now(), user.id), db.prepare(`INSERT INTO settings(k,v) VALUES('attendance_start',?) ON CONFLICT(k) DO NOTHING`).bind(today())]);
    return json({ ok: true, token });
  }
  const dvM = path.match(/^\/devices\/([0-9a-f]{6})$/);
  if (dvM && m === "DELETE") { if (!admin) return err("Só o admin", 403); await db.prepare(`UPDATE devices SET active=0 WHERE substr(token,1,6)=?`).bind(dvM[1]).run(); return json({ ok: true }); }

  // Horários
  const schM = path.match(/^\/users\/(\d+)\/schedule$/);
  if (schM && m === "GET") { if (!mgr) return err("Só a gerência", 403); return json({ rows: (await db.prepare(`SELECT dow,start,end FROM schedules WHERE user_id=?`).bind(+schM[1]).all()).results }); }
  if (schM && m === "PUT") {
    if (!admin) return err("Só o admin pode alterar horários", 403);
    const uid = +schM[1], st = [db.prepare(`DELETE FROM schedules WHERE user_id=?`).bind(uid)];
    (body.rows || []).forEach(r => { if (hm2min(r.start) != null && hm2min(r.end) != null) st.push(db.prepare(`INSERT INTO schedules(user_id,dow,start,end) VALUES(?,?,?,?)`).bind(uid, +r.dow, r.start, r.end)); });
    if (body.ot_rate != null) st.push(db.prepare(`UPDATE users SET ot_rate=? WHERE id=?`).bind(Math.max(0, Math.round(+body.ot_rate || 0)), uid));
    await db.batch(st);
    return json({ ok: true });
  }

  // Assiduidade (relatório mensal)
  if (path === "/attendance" && m === "GET") {
    if (!mgr) return err("Só a gerência", 403);
    const mo = /^\d{4}-\d{2}$/.test(url.searchParams.get("month") || "") ? url.searchParams.get("month") : today().slice(0, 7);
    const last = new Date(Date.UTC(+mo.slice(0, 4), +mo.slice(5, 7), 0)).getUTCDate();
    const tol = +(((await db.prepare(`SELECT v FROM settings WHERE k='late_tolerance'`).first()) || {}).v ?? 10);
    const aStart = ((await db.prepare(`SELECT v FROM settings WHERE k='attendance_start'`).first()) || {}).v || "9999-12-31";
    const users = (await db.prepare(`SELECT id,name,ot_rate,created FROM users WHERE active=1 AND id IN (SELECT DISTINCT user_id FROM schedules UNION SELECT DISTINCT user_id FROM shifts WHERE day LIKE ?)`).bind(mo + "%").all()).results;
    const sch = (await db.prepare(`SELECT * FROM schedules`).all()).results;
    const shifts = (await db.prepare(`SELECT * FROM shifts WHERE day LIKE ? ORDER BY in_ts`).bind(mo + "%").all()).results;
    const td = today(), out = [];
    for (const u of users) {
      const days = [], T = { late_n: 0, late_min: 0, absent: 0, early_min: 0, extra_min: 0, worked_min: 0, open: 0 };
      for (let d = 1; d <= last; d++) {
        const day = `${mo}-${String(d).padStart(2, "0")}`; if (day > td) break;
        const dow = new Date(day + "T12:00:00Z").getUTCDay();
        const s = sch.find(x => x.user_id === u.id && x.dow === dow);
        const sh = shifts.filter(x => x.user_id === u.id && x.day === day);
        if (!s && !sh.length) continue;
        const r = { day, dow, start: s ? s.start : null, end: s ? s.end : null, shifts: sh.map(x => ({ id: x.id, in_ts: x.in_ts, out_ts: x.out_ts, note: x.note, edited: !!x.edited_by })), late: 0, early: 0, extra: 0, worked: 0, absent: false };
        if (sh.length) {
          const first = sh[0], lastS = sh[sh.length - 1];
          sh.forEach(x => { if (x.out_ts) r.worked += Math.round((x.out_ts - x.in_ts) / 60e3); else if (day < td) T.open++; });
          if (s) {
            const st = hm2min(s.start), en = hm2min(s.end), lin = mzMin(first.in_ts) - st;
            if (lin > tol) { r.late = lin; T.late_n++; T.late_min += lin; }
            if (lastS.out_ts) { const o = mzMin(lastS.out_ts); if (o > en) r.extra = o - en; else if (o < en) r.early = en - o; }
          } else r.extra = r.worked; // dia de folga trabalhado conta tudo como extra
        } else if (s && day < td && day >= aStart && day >= (u.created || "")) { r.absent = true; T.absent++; }
        else if (!sh.length) continue;
        T.early_min += r.early; T.extra_min += r.extra; T.worked_min += r.worked;
        days.push(r);
      }
      out.push({ id: u.id, name: u.name, ot_rate: u.ot_rate, totals: { ...T, extra_value: Math.round(T.extra_min / 60 * (u.ot_rate || 0)) }, days });
    }
    return json({ month: mo, tolerance: tol, rows: out });
  }
  const shM = path.match(/^\/shifts\/(\d+)$/);
  if ((path === "/shifts" && m === "POST") || (shM && (m === "PUT" || m === "DELETE"))) {
    if (!mgr) return err("Só a gerência pode corrigir o ponto", 403);
    if (m === "DELETE") { await db.prepare(`DELETE FROM shifts WHERE id=?`).bind(+shM[1]).run(); return json({ ok: true }); }
    const toTs = (day, hm) => { const mm = hm2min(hm); return mm == null ? null : Date.parse(day + "T00:00:00Z") - 2 * 3600e3 + mm * 60e3; };
    const day = /^\d{4}-\d{2}-\d{2}$/.test(body.day || "") ? body.day : null; if (!day) return err("Data inválida");
    const inTs = toTs(day, body.in), outTs = toTs(day, body.out);
    if (inTs == null) return err("Hora de entrada inválida");
    if (outTs != null && outTs <= inTs) return err("A saída tem de ser depois da entrada");
    const note = (body.note || "").slice(0, 200);
    if (m === "POST") await db.prepare(`INSERT INTO shifts(user_id,day,in_ts,out_ts,edited_by,note) VALUES(?,?,?,?,?,?)`).bind(+body.user_id, day, inTs, outTs, user.id, note).run();
    else await db.prepare(`UPDATE shifts SET in_ts=?, out_ts=?, edited_by=?, note=? WHERE id=?`).bind(inTs, outTs, user.id, note, +shM[1]).run();
    return json({ ok: true });
  }

  // Avaliações (gestão)
  if (path === "/reviews/requests" && m === "GET") {
    if (!mgr) return err("Só a gerência", 403);
    const since = new Date(Date.now() + 2 * 3600e3 - 60 * 864e5).toISOString().slice(0, 10);
    const rows = (await db.prepare(`SELECT s.id, s.day, s.customer, s.phone, s.subtotal, s.review_token, (SELECT GROUP_CONCAT(name, ' · ') FROM sale_items WHERE sale_id=s.id) items, (SELECT COUNT(*) FROM reviews r WHERE r.sale_id=s.id) done FROM sales s WHERE s.void=0 AND s.day>=? AND s.review_token IS NOT NULL ORDER BY s.id DESC LIMIT 150`).bind(since).all()).results;
    return json({ rows });
  }
  if (path === "/reviews/admin" && m === "GET") {
    if (!mgr) return err("Só a gerência", 403);
    return json({ rows: (await db.prepare(`SELECT r.*, (r.sale_id IS NOT NULL) verified FROM reviews r ORDER BY CASE status WHEN 'pending' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END, id DESC LIMIT 300`).all()).results });
  }
  if (path === "/reviews" && m === "POST") {
    if (!mgr) return err("Só a gerência", 403);
    const rating = Math.round(+body.rating || 0); if (rating < 1 || rating > 5) return err("Escolhe as estrelas");
    if (!String(body.name || "").trim()) return err("Escreve o nome do cliente");
    if (!String(body.text || "").trim()) return err("Escreve o comentário");
    const ins = await db.prepare(`INSERT INTO reviews(product_id,name,city,rating,text,source,status,day,created,by_user) VALUES(?,?,?,?,?,?,'approved',?,?,?)`).bind(body.product_id || null, String(body.name).trim().slice(0, 40), String(body.city || "").trim().slice(0, 40), rating, String(body.text).trim().slice(0, 600), body.source || "WhatsApp", /^\d{4}-\d{2}-\d{2}$/.test(body.day || "") ? body.day : today(), Date.now(), user.id).run();
    try { await saveReviewPhoto(db, ins.meta.last_row_id, body.photo); } catch (e) { return err(e.message); }
    return json({ ok: true });
  }
  const apM = path.match(/^\/reviews\/(\d+)\/approve$/);
  if (apM && m === "POST") {
    if (!mgr) return err("Só a gerência", 403);
    const r = await db.prepare(`SELECT * FROM reviews WHERE id=?`).bind(+apM[1]).first();
    if (!r) return err("Avaliação não encontrada", 404);
    const list = [...new Set((Array.isArray(body.products) ? body.products : []).map(String).filter(Boolean))].slice(0, 20);
    await db.prepare(`UPDATE reviews SET status='approved', product_id=? WHERE id=?`).bind(list[0] || null, r.id).run();
    const photoSrc = r.has_photo ? (r.photo_of || r.id) : null;
    const st = list.slice(1).map(pid => db.prepare(`INSERT INTO reviews(product_id,name,city,rating,text,source,status,sale_id,day,created,ip,has_photo,photo_of,products) VALUES(?,?,?,?,?,?,'approved',?,?,?,?,?,?,NULL)`).bind(pid, r.name, r.city, r.rating, r.text, r.source, r.sale_id, r.day, Date.now(), r.ip, photoSrc ? 1 : 0, photoSrc));
    if (st.length) await db.batch(st);
    return json({ ok: true, n: Math.max(1, list.length) });
  }
  const rvM = path.match(/^\/reviews\/(\d+)$/);
  if (rvM && (m === "PUT" || m === "DELETE")) {
    if (!mgr) return err("Só a gerência", 403);
    if (m === "DELETE") {
      const shared = await db.prepare(`SELECT COUNT(*) n FROM reviews WHERE photo_of=?`).bind(+rvM[1]).first();
      const st = [db.prepare(`DELETE FROM reviews WHERE id=?`).bind(+rvM[1])];
      if (!shared.n) st.unshift(db.prepare(`DELETE FROM review_photos WHERE review_id=?`).bind(+rvM[1]));
      await db.batch(st); return json({ ok: true });
    }
    const sets = [], b = [];
    if (["pending", "approved", "rejected"].includes(body.status)) { sets.push("status=?"); b.push(body.status); }
    if (body.featured != null) { sets.push("featured=?"); b.push(body.featured ? 1 : 0); }
    ["name", "city", "text", "product_id"].forEach(k => { if (body[k] != null) { sets.push(`${k}=?`); b.push(String(body[k]).slice(0, 600) || null); } });
    if (body.rating != null) { sets.push("rating=?"); b.push(Math.max(1, Math.min(5, Math.round(+body.rating)))); }
    if (sets.length) await db.prepare(`UPDATE reviews SET ${sets.join(",")} WHERE id=?`).bind(...b, +rvM[1]).run();
    if (body.photo === "") { const sh = await db.prepare(`SELECT COUNT(*) n FROM reviews WHERE photo_of=?`).bind(+rvM[1]).first(); await db.batch([...(sh.n ? [] : [db.prepare(`DELETE FROM review_photos WHERE review_id=?`).bind(+rvM[1])]), db.prepare(`UPDATE reviews SET has_photo=0, photo_of=NULL WHERE id=?`).bind(+rvM[1])]); }
    else if (body.photo) { try { await saveReviewPhoto(db, +rvM[1], body.photo); await db.prepare(`UPDATE reviews SET photo_of=NULL WHERE id=?`).bind(+rvM[1]).run(); } catch (e) { return err(e.message); } }
    return json({ ok: true });
  }

  // Caixa (cash na loja)
  if (path === "/cash" && m === "GET") {
    // tudo numa só ida à base de dados; "desde" = última recolha (por id, como antes)
    const SINCE = `COALESCE((SELECT ts FROM cash_moves WHERE type='recolha' ORDER BY id DESC LIMIT 1),0)`;
    const [lR, bR, sR, eR, mR] = await db.batch([
      db.prepare(`SELECT c.*, u.name AS by_name FROM cash_moves c LEFT JOIN users u ON u.id=c.user_id WHERE c.type='recolha' ORDER BY c.id DESC LIMIT 1`),
      cashBalQ(),
      db.prepare(`SELECT s.id,s.day,s.ts,s.subtotal,s.delivery,s.customer,u.name AS seller FROM sales s JOIN users u ON u.id=s.user_id WHERE s.void=0 AND s.imported=0 AND s.payment='Cash' AND s.ts>${SINCE} ORDER BY s.id`),
      db.prepare(`SELECT e.id,e.day,e.ts,e.type,e.amount,e.notes,u.name AS by_name FROM expenses e LEFT JOIN users u ON u.id=e.user_id WHERE e.paid_cash=1 AND e.ts>${SINCE} ORDER BY e.id`),
      db.prepare(`SELECT c.*, u.name AS by_name FROM cash_moves c LEFT JOIN users u ON u.id=c.user_id ORDER BY c.id DESC LIMIT 30`)]);
    const last = lR.results[0] || null;
    const since = last ? last.ts : 0;
    const balance = bR.results[0].t;
    const sales = sR.results, expenses = eR.results, moves = mR.results;
    return json({ balance, since, last, sales, expenses, moves });
  }
  if (path === "/cash" && m === "POST") {
    const type = ["recolha", "ajuste", "abertura"].includes(body.type) ? body.type : "recolha";
    if (!mgr) return err("Só a gerência pode registar movimentos de caixa", 403);
    const amount = Math.round(+body.amount || 0);
    if (type !== "ajuste" && !(amount > 0)) return err("Valor inválido");
    await db.prepare(`INSERT INTO cash_moves(ts,day,type,amount,counted,expected,user_id,notes) VALUES(?,?,?,?,?,?,?,?)`)
      .bind(Date.now(), today(), type, amount, body.counted === "" || body.counted == null ? null : Math.round(+body.counted), body.expected == null ? null : Math.round(+body.expected), user.id, (body.notes || "").slice(0, 200)).run();
    // Diferença entre contado e esperado vira ajuste, para o saldo bater com a realidade
    if (type === "recolha" && body.counted != null && body.counted !== "" && body.expected != null) {
      const dif = Math.round(+body.counted) - Math.round(+body.expected);
      if (dif) await db.prepare(`INSERT INTO cash_moves(ts,day,type,amount,user_id,notes) VALUES(?,?,?,?,?,?)`).bind(Date.now() - 1, today(), "ajuste", dif, user.id, "diferença na contagem").run();
    }
    return json({ ok: true });
  }

  // Definições (admin): ex. preço de artigos sem preço
  if (path === "/settings" && m === "PUT") {
    if (!admin) return err("Só o admin", 403);
    const stmts = Object.entries(body || {}).map(([k, v]) => db.prepare(`INSERT INTO settings(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v`).bind(k, String(v)));
    if (stmts.length) await db.batch(stmts);
    return json({ ok: true });
  }


  // Entregas (motoboy)
  if (path === "/deliveries" && m === "GET") {
    const from = url.searchParams.get("from") || today(), to = url.searchParams.get("to") || today();
    await db.prepare(`INSERT INTO settings(k,v) VALUES('dlv_start',?) ON CONFLICT(k) DO NOTHING`).bind(today()).run();
    const start = (await db.prepare(`SELECT v FROM settings WHERE k='dlv_start'`).first()).v;
    const rows = (await db.prepare(`SELECT d.*, u.name by_name, s.subtotal sale_total, s.void sale_void FROM deliveries d LEFT JOIN users u ON u.id=d.user_id LEFT JOIN sales s ON s.id=d.sale_id WHERE (d.day BETWEEN ? AND ?) OR d.status='Pendente' ORDER BY d.day DESC, d.id DESC`).bind(from, to).all()).results;
    return json({ rows, start });
  }
  const DF = (b, d = {}) => {
    const km = b.km === "" || b.km == null ? null : Math.round(+String(b.km).replace(",", ".") * 10) / 10;
    const kt = b.km_total === "" || b.km_total == null ? null : Math.round(+String(b.km_total).replace(",", ".") * 10) / 10;
    return {
      day: /^\d{4}-\d{2}-\d{2}$/.test(b.day || "") ? b.day : (d.day || today()),
      kind: ["Entrega", "Levantamento", "Outro"].includes(b.kind) ? b.kind : (d.kind || "Entrega"),
      customer: String(b.customer ?? d.customer ?? "").slice(0, 80), phone: String(b.phone ?? d.phone ?? "").slice(0, 30),
      address: String(b.address ?? d.address ?? "").slice(0, 300), lat: b.lat !== undefined ? (+b.lat || null) : (d.lat ?? null), lng: b.lng !== undefined ? (+b.lng || null) : (d.lng ?? null),
      km: b.km !== undefined ? (km > 0 ? km : null) : (d.km ?? null), km_total: b.km_total !== undefined ? (kt > 0 ? kt : null) : (d.km_total ?? null),
      fee: b.fee !== undefined ? (b.fee === "" || b.fee == null ? null : Math.round(+String(b.fee).replace(/\D/g, "") || 0)) : (d.fee ?? null),
      status: ["Pendente", "Entregue", "Cancelada"].includes(b.status) ? b.status : (d.status || "Pendente"),
      notes: String(b.notes ?? d.notes ?? "").slice(0, 300),
    };
  };
  if (path === "/deliveries" && m === "POST") {
    const x = DF(body || {});
    const dAt = x.status === "Entregue" ? Date.now() : null;
    const r = await db.prepare(`INSERT INTO deliveries(day,kind,customer,phone,address,lat,lng,km,km_total,fee,status,delivered_at,notes,user_id,ts) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .bind(x.day, x.kind, x.customer, x.phone, x.address, x.lat, x.lng, x.km, x.km_total, x.fee, x.status, dAt, x.notes, user.id, Date.now()).run();
    return json({ ok: true, id: r.meta.last_row_id });
  }
  const dM = path.match(/^\/deliveries\/(\d+)$/);
  if (dM && m === "PUT") {
    const cur = await db.prepare(`SELECT * FROM deliveries WHERE id=?`).bind(+dM[1]).first();
    if (!cur) return err("Entrega não encontrada", 404);
    if (!mgr && cur.status === "Entregue" && cur.user_id !== user.id) return err("Só a gerência pode alterar entregas já concluídas", 403);
    const x = DF(body || {}, cur);
    let dAt = cur.delivered_at;
    if (x.status === "Entregue" && cur.status !== "Entregue") dAt = Date.now();
    if (x.status !== "Entregue") dAt = null;
    if (x.status === "Entregue" && body.delivered_at && mgr) dAt = +body.delivered_at;
    await db.prepare(`UPDATE deliveries SET day=?,kind=?,customer=?,phone=?,address=?,lat=?,lng=?,km=?,km_total=?,fee=?,status=?,delivered_at=?,notes=? WHERE id=?`)
      .bind(x.day, x.kind, x.customer, x.phone, x.address, x.lat, x.lng, x.km, x.km_total, x.fee, x.status, dAt, x.notes, +dM[1]).run();
    return json({ ok: true });
  }
  if (dM && m === "DELETE") {
    if (!mgr) return err("Só a gerência", 403);
    await db.prepare(`DELETE FROM deliveries WHERE id=?`).bind(+dM[1]).run();
    return json({ ok: true });
  }

  // Relatório por período (admin)

  if (path === "/report/charts" && m === "GET") {
    if (!admin) return err("Só o admin", 403);
    const rows = (await db.prepare(`SELECT day, subtotal, delivery, payment, channel, customer_id cid FROM sales WHERE void=0 ORDER BY day, id`).all()).results;
    const M = {}, seen = {}, WD = [0, 0, 0, 0, 0, 0, 0].map(() => ({ v: 0, n: 0, days: new Set() }));
    const payK = p => { const f = String(p || "").split("+")[0].trim(); if (/mola/i.test(f)) return "e-Mola"; if (/pesa/i.test(f)) return "M-Pesa"; if (/^pos$/i.test(f)) return "POS"; if (/cash/i.test(f)) return "Cash"; return f && f !== "—" ? "Bancos/outros" : "Bancos/outros"; };
    const chK = c => ({ Loja: "Loja", Delivery: "Delivery", WhatsApp: "WhatsApp", Evento: "Evento" }[c] || "Loja");
    for (const r of rows) {
      const k = r.day.slice(0, 7); const x = M[k] = M[k] || { k, v: 0, dl: 0, n: 0, nw: 0, ret: 0, anon: 0, pay: {}, ch: {}, days: new Set(), cs: new Set() };
      x.v += r.subtotal; x.dl += r.delivery || 0; x.n++; x.days.add(r.day);
      const pk = payK(r.payment); x.pay[pk] = (x.pay[pk] || 0) + r.subtotal;
      const ck = chK(r.channel); x.ch[ck] = (x.ch[ck] || 0) + r.subtotal;
      if (r.cid) { if (!x.cs.has(r.cid)) { x.cs.add(r.cid); if (!seen[r.cid]) { seen[r.cid] = k; x.nw++; } else if (seen[r.cid] !== k) x.ret++; } } else x.anon++;
      const wd = (new Date(r.day + "T12:00:00Z").getUTCDay() + 6) % 7; WD[wd].v += r.subtotal; WD[wd].n++; WD[wd].days.add(r.day);
    }
    const months = Object.values(M).sort((a, b) => a.k < b.k ? -1 : 1).map(x => ({ k: x.k, v: x.v, dl: x.dl, n: x.n, nw: x.nw, ret: x.ret, anon: x.anon, pay: x.pay, ch: x.ch, days: x.days.size }));
    const weekday = WD.map((w, i) => ({ i, v: w.v, n: w.n, days: w.days.size }));
    return json({ months, weekday, today: today() });
  }
  if (path === "/report" && m === "GET") {
    if (!admin) return err("Só o admin", 403);
    const from = url.searchParams.get("from") || today(), to = url.searchParams.get("to") || today();
    const prP = env.ASSETS.fetch(new URL("/pos/products.json", req.url)).then(r => r.json()).catch(() => []);
    const [r1, r2, r3, r4, r5] = await db.batch([
      db.prepare(`SELECT day, COUNT(*) n, SUM(subtotal) total, SUM(delivery) delivery FROM sales WHERE void=0 AND day BETWEEN ? AND ? GROUP BY day ORDER BY day`).bind(from, to),
      db.prepare(`SELECT i.product_id, i.name, SUM(i.qty) qty, SUM(i.qty*i.unit_price) total FROM sale_items i JOIN sales s ON s.id=i.sale_id WHERE s.void=0 AND s.day BETWEEN ? AND ? AND i.product_id<>'hist' GROUP BY i.product_id`).bind(from, to),
      db.prepare(`SELECT i.name, i.qty*i.unit_price total FROM sale_items i JOIN sales s ON s.id=i.sale_id WHERE s.void=0 AND s.day BETWEEN ? AND ? AND i.product_id='hist'`).bind(from, to),
      db.prepare(`SELECT u.id, u.name, u.role, u.commission, COUNT(*) n, SUM(s.subtotal) total FROM sales s JOIN users u ON u.id=s.user_id WHERE s.void=0 AND s.day BETWEEN ? AND ? GROUP BY u.id ORDER BY total DESC`).bind(from, to),
      db.prepare(`SELECT s.id, s.day, s.ts, s.subtotal, s.delivery, s.payment, s.receipt, u.name seller, (SELECT GROUP_CONCAT(name, ' + ') FROM sale_items WHERE sale_id=s.id) items FROM sales s JOIN users u ON u.id=s.user_id WHERE s.void=0 AND s.imported=0 AND s.day BETWEEN ? AND ? ORDER BY s.id`).bind(from, to),
    ]);
    const byDay = r1.results, topPos = r2.results, histItems = r3.results;
    const acc = {};
    const add = (key, label, qty, total) => { const a = acc[key] = acc[key] || { name: label, qty: 0, total: 0 }; a.qty += qty; a.total += total; };
    let PR = {}; try { (await prP).forEach(p => PR[p.id] = p); } catch (e) {}
    const PFX = { "Colar com Pingente": "Colar", "Colares": "Colar", "Mascotes": "Mascote", "Anéis": "Anel", "Brincos": "", "Pérolas": "", "Magnolia": "Anel Magnolia" };
    topPos.forEach(r => { const p = PR[r.product_id]; let nm = r.name; if (p) { const pf = PFX[p.cat] || ""; nm = pf && !histKey(p.name).startsWith(histKey(pf).split(" ")[0]) ? pf + " " + p.name : p.name; } add(histKey(nm), nm, r.qty, r.total); });
    histItems.forEach(r => { const ps = histParts(r.name); const tq = ps.reduce((a, x) => a + x.qty, 0) || 1; ps.forEach(x => add(x.key, x.label, x.qty, r.total * x.qty / tq)); });
    const top = Object.values(acc).map(x => ({ ...x, total: Math.round(x.total) })).sort((a, b) => b.qty - a.qty || b.total - a.total).slice(0, 25);
    const bySeller = r4.results, posSales = r5.results;
    return json({ from, to, byDay, top, bySeller, posSales });
  }

  return err("Rota desconhecida", 404);
}
