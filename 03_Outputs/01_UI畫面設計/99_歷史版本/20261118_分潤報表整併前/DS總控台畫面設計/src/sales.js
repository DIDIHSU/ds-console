import { DEMO_DATE } from './data.js';
import { esc, btn, section } from './ui.js';
import { table } from './screens.js';

const salesSources = { code: '優惠碼推薦', manual: '後台轉派' };
const salesTypes = ['首購', '續約', '升級'];
const salesMoney = value => 'NT$' + value.toLocaleString('zh-TW', { maximumFractionDigits: 2 });
const salesOptions = (items, current) => items.map(([id, label]) =>
  `<option value="${esc(id)}" ${id === current ? 'selected' : ''}>${esc(label)}</option>`).join('');
const salesDefault = product => product.salesRates || { code: 0, manual: 0 };
const salesCompany = (state, id) => state.companies.find(company => company.id === id);
const salesProduct = (state, id) => state.products.find(product => product.id === id);
const salesPartner = (state, id) => state.sales.partners.find(partner => partner.id === id);
const salesRate = (state, partner, product, source) =>
  partner.rates[product]?.[source] ?? salesDefault(salesProduct(state, product))[source];

export function initSales(state) {
  const rates = { e2b: { code: 10, manual: 5 }, web: { code: 15, manual: 8 } };
  for (const product of state.products) product.salesRates = rates[product.id] || salesDefault(product);
  state.sales = {
    partners: [
      { id: 'sales-wang', name: '王怡婷', code: 'WANG10', rates: structuredClone(rates) },
      { id: 'sales-li', name: '李承恩', code: 'LEE15', rates: structuredClone(rates) },
    ],
    transactions: [],
  };
  const scenarios = [
    ['c1', 'e2b', 'sales-wang', 'code', '2026-08-12', [
      ['2026-08-12', '首購', 10000], ['2026-09-12', '續約', 10000], ['2026-10-01', '升級', 12000],
    ]],
    ['c1', 'web', 'sales-li', 'manual', '2026-09-15', [
      ['2026-09-10', '首購', 24000], ['2026-09-22', '升級', 6000], ['2026-10-03', '升級', 18000],
    ]],
    ['c3', 'e2b', 'sales-li', 'code', '2026-08-28', [
      ['2026-08-28', '首購', 7500], ['2026-09-28', '續約', 7500], ['2026-10-02', '升級', 9000],
    ]],
  ];
  for (const [company, product, partner, source, date, payments] of scenarios) {
    const entitlement = state.entitlements.find(item => item.company === company && item.product === product);
    if (!entitlement) continue;
    entitlement.salesAssignment = { partner, source, date };
    for (const [paidOn, type, amount] of payments) recordSalesPayment(state, entitlement, paidOn, type, amount);
  }
}

export function recordSalesPayment(state, entitlement, date, type, amount) {
  const assignment = entitlement.salesAssignment;
  const eligible = assignment && date >= assignment.date ? assignment : null;
  const partner = eligible && salesPartner(state, eligible.partner);
  const rate = partner ? salesRate(state, partner, entitlement.product, eligible.source) : null;
  state.sales.transactions.push({
    company: entitlement.company, product: entitlement.product, date, type, amount,
    partner: partner?.id, source: eligible?.source, rate,
    commission: rate === null ? 0 : Math.round(amount * rate) / 100,
  });
}

const rateFields = rates => Object.entries(salesSources).map(([key, label]) =>
  `<label>${label}（%）<input required type="number" name="${key}" min="0" max="100" step="0.01" value="${rates[key]}"></label>`).join('');
const salesForm = (kind, id, fields, label = '儲存') =>
  `<form class="sales-form" data-sales-form="${kind}" data-id="${esc(id)}">${fields}<button type="submit" class="btn primary">${label}</button><p class="sales-error" role="alert" hidden></p></form>`;

export function productSalesSettings(state, id) {
  const product = salesProduct(state, id);
  return section('分潤設定', '新增合作業務時，會帶入本產品的兩套預設比例。既有業務的比例可在業務管理調整。',
    salesForm('defaults', id, rateFields(salesDefault(product))));
}

export function companySalesSummary(state, entitlement) {
  const assignment = entitlement.salesAssignment;
  const partner = assignment && salesPartner(state, assignment.partner);
  const label = partner ? `${esc(partner.name)} · ${salesSources[assignment.source]}` : '待指派';
  return `<small>合作業務：${label}</small>` +
    btn('查看業務歸屬', 'detailTab', 'data-tab="sales"', 'small ghost');
}

export function companySalesPanel(state, view, entitlement) {
  const assignment = entitlement.salesAssignment;
  const partner = assignment && salesPartner(state, assignment.partner);
  const body = partner ? `<p><strong>${esc(partner.name)}</strong> · ${salesSources[assignment.source]} ·
    ${assignment.source === 'code' ? `優惠碼 ${esc(partner.code)} · ` : ''}生效日 ${assignment.date} ·
    目前適用 ${salesRate(state, partner, entitlement.product, assignment.source)}%</p>` :
    salesForm('assign', entitlement.id,
      `<label>合作業務<select required name="partner">${salesOptions([['', '請選擇業務'], ...state.sales.partners.map(item => [
        item.id, `${item.name} · 後台轉派 ${salesRate(state, item, entitlement.product, 'manual')}%`
      ])])}</select></label>`, '確認指派');
  const transactions = state.sales.transactions.filter(row => row.company === entitlement.company && row.product === entitlement.product);
  const code = !assignment && !transactions.length ? '<label>業務優惠碼<input name="code" placeholder="選填"></label>' : '';
  const types = transactions.length ? salesTypes.slice(1) : salesTypes.slice(0, 1);
  return section('合作業務', partner ? '此業務負責本產品的推薦與輔導。' : '待指派。後台轉派只計算指派生效後的交易。', body)
    + section('模擬付款', `展示付款日 ${DEMO_DATE}。金額使用手動輸入的分潤基礎。`,
      salesForm('payment', entitlement.id, `<label>交易類型<select name="type">${salesOptions(types.map(type => [type, type]))}</select></label>
        <label>計入分潤的金額<input required name="amount" type="number" min="0.01" max="999999999" step="0.01"></label>${code}`, '記錄展示付款'))
    + section('產品交易紀錄', '', salesTransactions(view, state, transactions));
}

function salesTransactions(view, state, rows) {
  return table({ ...view, query: '' }, 'salesTransactions', ['付款日','客戶公司','產品','交易','業務','來源','金額','比例','分潤'],
    [...rows].reverse().sort((a, b) => b.date.localeCompare(a.date)).map(row => ({ cells: [
      row.date, esc(salesCompany(state, row.company)?.name || row.company),
      esc(salesProduct(state, row.product)?.name || row.product), row.type,
      esc(salesPartner(state, row.partner)?.name || '—'), salesSources[row.source] || '未計分潤',
      salesMoney(row.amount), row.rate === null ? '—' : `${row.rate}%`, salesMoney(row.commission),
    ] })));
}

function salesPie(entries, groupNames) {
  const total = entries.reduce((sum, item) => sum + item.code + item.manual, 0);
  if (!total) return '<p class="sales-chart">目前篩選條件下沒有可繪製的分潤金額。</p>';
  let offset = 0;
  const slices = entries.filter(item => item.code + item.manual > 0).map((item, index) => {
    const amount = item.code + item.manual;
    const share = amount / total;
    const start = offset;
    offset += share;
    const color = `hsl(${(194 + index * 137.508) % 360} 55% ${index % 2 ? 38 : 45}%)`;
    return { item, amount, share, start, end: offset, color };
  });
  const gradient = slices.map(({ color, start, end }, index) =>
    `${color} ${start * 100}% ${index === slices.length - 1 ? 100 : end * 100}%`).join(', ');
  const percent = new Intl.NumberFormat('zh-TW', { style: 'percent', maximumFractionDigits: 1 });
  return `<div class="sales-chart sales-pie-layout">
    <div class="sales-pie" style="background: conic-gradient(${gradient})" aria-hidden="true"></div>
    <div><h3>分潤合計 ${salesMoney(total)}</h3><ul class="sales-pie-legend">
      ${slices.map(({ item, amount, share, color }) => `<li>
        <span class="sales-key" style="background:${color}" aria-hidden="true"></span>
        <div><strong>${groupNames(item).map(esc).join(' · ')}</strong> · ${salesMoney(amount)}（${percent.format(share)}）
        <small>優惠碼推薦 ${salesMoney(item.code)} · 後台轉派 ${salesMoney(item.manual)}</small></div>
      </li>`).join('')}
    </ul></div>
  </div>`;
}

function salesReport(state, view, detail) {
  const start = view.salesStartMonth ?? '2026-08';
  const end = view.salesEndMonth ?? DEMO_DATE.slice(0, 7);
  const filters = `
    <label>起始月份<input type="month" data-view="salesStartMonth" value="${esc(start)}"></label>
    <label>結束月份<input type="month" data-view="salesEndMonth" value="${esc(end)}"></label>
    <label>業務<select data-view="salesPartner">${salesOptions([['', '全部業務'], ...state.sales.partners.map(item => [item.id, item.name])], view.salesPartner)}</select></label>
    <label>產品<select data-view="salesProduct">${salesOptions([['', '全部產品'], ...state.products.map(item => [item.id, item.name])], view.salesProduct)}</select></label>`;
  const description = '依付款月份區間、合作業務與產品查詢，包含起訖月份。';
  if (!start || !end || start > end) {
    const message = !start || !end ? '請選擇起始月份與結束月份。' : '結束月份須為起始月份或之後。';
    return section(detail ? '交易明細' : '每月分潤', description,
      `<div class="sales-form">${filters}</div><p role="alert">${message}</p>`);
  }
  const rows = state.sales.transactions.filter(row => {
    const month = row.date.slice(0, 7);
    return row.partner && month >= start && month <= end &&
      (!view.salesPartner || row.partner === view.salesPartner) && (!view.salesProduct || row.product === view.salesProduct);
  });
  if (detail) return section('交易明細', description,
    `<div class="sales-form">${filters}</div>` + salesTransactions(view, state, rows));
  const groups = new Map();
  for (const row of rows) {
    const key = JSON.stringify([row.partner, row.product]);
    if (!groups.has(key)) groups.set(key, { partner: row.partner, product: row.product, amount: 0, code: 0, manual: 0 });
    const group = groups.get(key);
    group.amount += row.amount;
    group[row.source] += row.commission;
  }
  const entries = [...groups.values()];
  const groupNames = item => [salesPartner(state, item.partner).name, salesProduct(state, item.product).name];
  const mode = view.salesMode || 'table';
  return section('每月分潤', description, `<div class="sales-form">${filters}
    <div class="sales-toggle" role="group" aria-label="報表檢視">${['table','chart'].map(key =>
      btn(key === 'table' ? '表格' : '圖表', 'salesView', `data-tab="${key}" aria-pressed="${key === mode}"`, key === mode ? 'selected' : 'ghost')).join('')}</div>
    </div>` + (mode === 'chart' ? salesPie(entries, groupNames) : table(view, 'salesReport', ['業務','產品','銷售額','優惠碼推薦分潤','後台轉派分潤','分潤合計'],
    entries.map(item => ({ cells: [...groupNames(item).map(esc), ...[item.amount,item.code,item.manual,item.code+item.manual].map(salesMoney)] })))));
}

export function salesPage(state, view) {
  const tab = view.salesTab || 'report';
  const navigation = '<div class="sales-toggle" role="group" aria-label="業務管理">' +
    [['report','每月分潤'], ['transactions','交易明細'], ['partners','合作業務'], ['pending','待指派']].map(([key,label]) =>
      btn(label, 'salesTab', `data-tab="${key}" aria-pressed="${key === tab}"`, key === tab ? 'selected' : 'ghost')).join('') + '</div>';
  if (tab === 'report' || tab === 'transactions') return navigation + salesReport(state, view, tab === 'transactions');
  if (tab === 'pending') return navigation + section('待指派', '各公司產品獨立指派，指派前的付款不補算分潤。',
    salesClients(state, view, state.entitlements.filter(item => !item.salesAssignment)));
  return navigation + section('新增合作業務', '每個產品的兩套預設比例會在建立時帶入。',
    salesForm('partner', '', '<label>姓名<input name="name" required maxlength="60"></label><label>優惠碼<input name="code" required maxlength="32" pattern="[A-Za-z0-9_\\-]+" title="英文、數字、底線或連字號"></label>', '新增業務'))
    + section('合作業務清單', '', table(view, 'salesPartners', ['業務','優惠碼','公司產品數','操作'],
      state.sales.partners.map(item => ({ cells: [esc(item.name), esc(item.code),
        state.entitlements.filter(entry => entry.salesAssignment?.partner === item.id).length,
        btn('管理分潤', 'salesSelect', `data-id="${esc(item.id)}"`, 'small ghost')] }))));
}

function salesClients(state, view, entitlements) {
  return table(view, 'salesClients', ['客戶公司','產品','歸屬來源','操作'], entitlements.map(item => ({
    cells: [esc(salesCompany(state, item.company)?.name || item.company), esc(salesProduct(state, item.product)?.name || item.product),
      salesSources[item.salesAssignment?.source] || '待指派',
      btn(item.salesAssignment ? '查看歸屬' : '前往指派', 'salesCompany', `data-id="${esc(item.company)}" data-product="${esc(item.product)}"`, 'small ghost')],
  })));
}

export function salesPartnerDetail(state, view) {
  const partner = salesPartner(state, view.id);
  if (!partner) return section('找不到合作業務', '', '');
  return section(`${esc(partner.name)}的產品分潤`, `優惠碼 ${esc(partner.code)}`, state.products.map(product =>
      `<div class="sales-rate-row"><h3>${esc(product.name)}</h3>${salesForm('rates', product.id,
        rateFields({ code: salesRate(state, partner, product.id, 'code'), manual: salesRate(state, partner, product.id, 'manual') }))}</div>`).join(''))
    + section('負責的客戶與產品', '', salesClients(state, view,
      state.entitlements.filter(item => item.salesAssignment?.partner === partner.id)));
}

export function submitSales(state, view, form, log) {
  const fields = new FormData(form);
  const id = form.dataset.id;
  const code = String(fields.get('code') || '').trim().toUpperCase();
  switch (form.dataset.salesForm) {
    case 'defaults':
    case 'rates': {
      const product = salesProduct(state, id);
      const partner = form.dataset.salesForm === 'rates' ? salesPartner(state, view.id) : null;
      if (form.dataset.salesForm === 'rates' && !partner) throw new Error('找不到合作業務。');
      const before = partner ? {
        code: salesRate(state, partner, id, 'code'), manual: salesRate(state, partner, id, 'manual'),
      } : salesDefault(product);
      const rates = { code: Number(fields.get('code')), manual: Number(fields.get('manual')) };
      if (partner) partner.rates[id] = rates;
      else product.salesRates = rates;
      const format = value => `優惠碼推薦 ${value.code}%／後台轉派 ${value.manual}%`;
      log('調整分潤比例', partner ? `${partner.name}／${product.name}` : product.name, format(before), format(rates), '調整分潤規則', '業務管理');
      return '已儲存分潤比例';
    }
    case 'partner': {
      const name = String(fields.get('name')).trim();
      if (!name) throw new Error('請輸入業務姓名。');
      if (state.sales.partners.some(partner => partner.code === code)) throw new Error('這組優惠碼已被使用。');
      const partner = {
        id: 'sales-' + state.sales.partners.length,
        name, code, rates: Object.fromEntries(state.products.map(product => [product.id, { ...salesDefault(product) }])),
      };
      state.sales.partners.push(partner);
      return '已新增合作業務';
    }
    case 'assign':
    case 'payment': {
      const entitlement = state.entitlements.find(item => item.id === id);
      const assigning = form.dataset.salesForm === 'assign';
      const partner = assigning ? salesPartner(state, fields.get('partner')) :
        state.sales.partners.find(item => item.code === code);
      if (assigning && (!partner || entitlement.salesAssignment)) throw new Error('請重新檢查此產品的業務歸屬。');
      if (code && !partner) throw new Error('找不到此優惠碼，請確認後再記錄付款。');
      if (partner && !entitlement.salesAssignment) {
        entitlement.salesAssignment = { partner: partner.id, source: assigning ? 'manual' : 'code', date: DEMO_DATE };
        log('綁定合作業務', `${salesCompany(state, entitlement.company).name}／${salesProduct(state, entitlement.product).name}`,
          '待指派', partner.name, salesSources[entitlement.salesAssignment.source], '業務管理');
      }
      if (!assigning) recordSalesPayment(state, entitlement, DEMO_DATE, fields.get('type'), Number(fields.get('amount')));
      return assigning ? '已指派合作業務' : '已記錄展示付款';
    }
  }
}

