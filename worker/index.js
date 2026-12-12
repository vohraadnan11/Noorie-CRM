// Noorie CRM — Worker entry point.
// Serves the app and the /api/customer + /api/purchase routes (no login).

async function handleGetCustomer(request, env) {
  const url = new URL(request.url);
  const phone = (url.searchParams.get("phone") || "").trim();
  if (!phone) return Response.json({ error: "phone is required" }, { status: 400 });

  const customer = await env.DB.prepare(
    "SELECT phone, name FROM customers WHERE phone = ?"
  ).bind(phone).first();

  if (!customer) return Response.json({ phone, name: null, history: [], isNew: true });

  const { results: history } = await env.DB.prepare(
    "SELECT amount, product, date FROM purchases WHERE phone = ? ORDER BY date ASC"
  ).bind(phone).all();

  return Response.json({ phone, name: customer.name, history, isNew: false });
}

async function handlePostPurchase(request, env) {
  let body;
  try { body = await request.json(); } catch {
    return Response.json({ error: "invalid JSON body" }, { status: 400 });
  }

  const phone = (body.phone || "").trim();
  const amount = Number(body.amount);
  const name = (body.name || "").trim();
  const product = (body.product || "").trim();

  if (!phone || !amount || amount <= 0) {
    return Response.json({ error: "phone and a positive amount are required" }, { status: 400 });
  }

  const existing = await env.DB.prepare(
    "SELECT phone, name FROM customers WHERE phone = ?"
  ).bind(phone).first();

  if (!existing) {
    if (!name) return Response.json({ error: "name is required for a new customer" }, { status: 400 });
    await env.DB.prepare("INSERT INTO customers (phone, name) VALUES (?, ?)").bind(phone, name).run();
  }

  await env.DB.prepare("INSERT INTO purchases (phone, amount, product) VALUES (?, ?, ?)").bind(phone, amount, product).run();

  const finalName = existing ? existing.name : name;
  const { results: history } = await env.DB.prepare(
    "SELECT amount, product, date FROM purchases WHERE phone = ? ORDER BY date ASC"
  ).bind(phone).all();

  return Response.json({ phone, name: finalName, history });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    try {
      if (url.pathname === "/api/customer" && request.method === "GET") return await handleGetCustomer(request, env);
      if (url.pathname === "/api/search"   && request.method === "GET") return await handleSearchCustomers(request, env);
      if (url.pathname === "/api/purchase" && request.method === "POST") return await handlePostPurchase(request, env);
    } catch (err) {
      return Response.json({ error: "server error", detail: String(err) }, { status: 500 });
    }
    return env.ASSETS.fetch(request);
  }
};

async function handleSearchCustomers(request, env) {
  const url = new URL(request.url);
  const q = (url.searchParams.get("q") || "").trim();
  if (!q) return Response.json([]);
  const { results } = await env.DB.prepare(
    "SELECT phone, name FROM customers WHERE phone LIKE ?1 OR name LIKE ?1 ORDER BY phone LIMIT 6"
  ).bind(`%${q}%`).all();
  return Response.json(results || []);
}
