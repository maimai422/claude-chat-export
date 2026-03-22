/* =========================================================
   Claude 对话导出工具 — app.js
   ========================================================= */

// ── State ──────────────────────────────────────────────
let conversations = [];
let settings = loadSettings();

// ── DOM shortcuts ──────────────────────────────────────
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];

// ── Views ──────────────────────────────────────────────
const views = {
  upload: $('#view-upload'),
  main: $('#view-main'),
  chat: $('#view-chat'),
  settings: $('#view-settings'),
};

function showView(name) {
  Object.values(views).forEach((v) => v.classList.remove('active'));
  views[name].classList.add('active');
  if (name === 'main') window.scrollTo(0, 0);
}

// ── Settings persistence ───────────────────────────────
function loadSettings() {
  try {
    const s = JSON.parse(localStorage.getItem('chat-export-settings'));
    return {
      humanName: s?.humanName || '我',
      claudeName: s?.claudeName || 'Claude',
      humanAvatar: s?.humanAvatar || null,   // null = emoji, string = dataURL or emoji
      claudeAvatar: s?.claudeAvatar || null,
      humanEmoji: s?.humanEmoji || '🧑',
      claudeEmoji: s?.claudeEmoji || '🤖',
    };
  } catch {
    return { humanName: '我', claudeName: 'Claude', humanAvatar: null, claudeAvatar: null, humanEmoji: '🧑', claudeEmoji: '🤖' };
  }
}
function saveSettings() {
  localStorage.setItem('chat-export-settings', JSON.stringify(settings));
}

// ── Toast ──────────────────────────────────────────────
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.hidden = false;
  el.classList.add('show');
  clearTimeout(el._t);
  el._t = setTimeout(() => { el.classList.remove('show'); setTimeout(() => el.hidden = true, 300); }, 2200);
}

// ── Helpers ────────────────────────────────────────────
function fmtDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function fmtDateShort(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
function escHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function estimateChars(conv) {
  let total = 0;
  for (const m of conv.chat_messages) {
    for (const c of m.content) {
      if (c.text) total += c.text.length;
      if (c.thinking) total += c.thinking.length;
    }
  }
  return total;
}

function getFirstTimestamp(conv) {
  const m = conv.chat_messages[0];
  if (!m) return null;
  return m.content?.[0]?.start_timestamp || m.created_at;
}
function getLastTimestamp(conv) {
  const m = conv.chat_messages[conv.chat_messages.length - 1];
  if (!m) return null;
  const c = m.content;
  return c?.[c.length - 1]?.stop_timestamp || c?.[c.length - 1]?.start_timestamp || m.created_at;
}

// ── Parse JSON ─────────────────────────────────────────
function parseConversations(json) {
  if (!Array.isArray(json)) throw new Error('JSON 格式不正确');
  return json.map((c) => ({
    uuid: c.uuid,
    name: c.name || '未命名对话',
    created_at: c.created_at,
    updated_at: c.updated_at,
    chat_messages: (c.chat_messages || []).map((m) => ({
      uuid: m.uuid,
      sender: m.sender,
      created_at: m.created_at,
      content: (m.content || []).map((b) => ({
        type: b.type,
        text: b.text || '',
        thinking: b.thinking || '',
        start_timestamp: b.start_timestamp,
        stop_timestamp: b.stop_timestamp,
      })),
    })),
  })).filter((conv) => {
    // Filter out empty / deleted conversations:
    // conversations with no messages, or where ALL message content is empty
    if (conv.chat_messages.length === 0) return false;
    const hasAnyContent = conv.chat_messages.some((m) =>
      m.content.some((b) => b.text.trim() || b.thinking.trim())
    );
    return hasAnyContent;
  });
}

// ── Render conversation list ───────────────────────────
function renderList(list) {
  const container = $('#conversation-list');
  container.innerHTML = '';
  if (list.length === 0) {
    container.innerHTML = '<div class="search-empty">没有对话</div>';
    return;
  }
  list.forEach((conv, idx) => {
    const chars = estimateChars(conv);
    const first = fmtDateShort(getFirstTimestamp(conv));
    const last = fmtDateShort(getLastTimestamp(conv));
    const dateRange = first === last ? first : `${first} ~ ${last}`;

    const el = document.createElement('div');
    el.className = 'conv-item';
    el.innerHTML = `
      <input type="checkbox" class="conv-check" data-idx="${idx}">
      <div class="conv-info">
        <div class="conv-name">${escHtml(conv.name)}</div>
        <div class="conv-detail">
          ${conv.chat_messages.length} 条消息 · 约 ${chars.toLocaleString()} 字符<br>
          ${dateRange}
        </div>
      </div>
      <span class="conv-arrow">›</span>
    `;

    // Click on info area opens chat, click on checkbox just checks
    el.querySelector('.conv-info').addEventListener('click', () => openChat(idx));
    el.querySelector('.conv-arrow').addEventListener('click', () => openChat(idx));
    el.querySelector('.conv-check').addEventListener('change', updateExportBtn);

    container.appendChild(el);
  });
}

function updateExportBtn() {
  const checked = $$('.conv-check:checked').length;
  $('#btn-export-selected').disabled = checked === 0;
}

// ── Render chat view ───────────────────────────────────
function openChat(idx) {
  const conv = conversations[idx];
  if (!conv) return;

  $('#chat-title').textContent = conv.name;
  const chars = estimateChars(conv);
  const first = fmtDateShort(getFirstTimestamp(conv));
  const last = fmtDateShort(getLastTimestamp(conv));
  const dateRange = first === last ? first : `${first} ~ ${last}`;
  $('#chat-meta').textContent = `${conv.chat_messages.length} 条消息 · 约 ${chars.toLocaleString()} 字符 · ${dateRange}`;

  const container = $('#chat-messages');
  container.innerHTML = '';

  for (const msg of conv.chat_messages) {
    const isHuman = msg.sender === 'human';
    const row = document.createElement('div');
    row.className = `msg-row ${isHuman ? 'human' : 'assistant'}`;

    // Avatar
    const avatarEl = document.createElement('div');
    avatarEl.className = 'msg-avatar';
    if (isHuman) {
      if (settings.humanAvatar) avatarEl.innerHTML = `<img src="${settings.humanAvatar}">`;
      else avatarEl.textContent = settings.humanEmoji;
    } else {
      if (settings.claudeAvatar) avatarEl.innerHTML = `<img src="${settings.claudeAvatar}">`;
      else avatarEl.textContent = settings.claudeEmoji;
    }

    // Body
    const body = document.createElement('div');
    body.className = 'msg-body';

    // Sender name
    const sender = document.createElement('div');
    sender.className = 'msg-sender';
    sender.textContent = isHuman ? settings.humanName : settings.claudeName;
    body.appendChild(sender);

    // Content blocks
    let timestamp = null;
    for (const block of msg.content) {
      if (block.type === 'thinking' && block.thinking) {
        // Thinking toggle
        const toggle = document.createElement('div');
        toggle.className = 'thinking-toggle';
        toggle.innerHTML = `<span class="arrow">▶</span> 思考过程`;
        const content = document.createElement('div');
        content.className = 'thinking-content';
        content.textContent = block.thinking;
        toggle.addEventListener('click', () => {
          toggle.classList.toggle('open');
          content.classList.toggle('open');
        });
        body.appendChild(toggle);
        body.appendChild(content);
      }
      if (block.type === 'text' && block.text) {
        const bubble = document.createElement('div');
        bubble.className = 'msg-bubble';
        bubble.textContent = block.text;
        body.appendChild(bubble);
      }
      // Track timestamp
      if (block.stop_timestamp) timestamp = block.stop_timestamp;
      else if (block.start_timestamp) timestamp = block.start_timestamp;
    }

    // Fallback timestamp
    if (!timestamp) timestamp = msg.created_at;

    // Timestamp
    if (timestamp) {
      const timeEl = document.createElement('div');
      timeEl.className = 'msg-time';
      timeEl.textContent = fmtDate(timestamp);
      body.appendChild(timeEl);
    }

    row.appendChild(avatarEl);
    row.appendChild(body);
    container.appendChild(row);
  }

  // Store current index for export
  container.dataset.convIdx = idx;
  showView('chat');
  container.scrollTop = 0;
}

// ── Export ──────────────────────────────────────────────
function convToTxt(conv) {
  const lines = [];
  lines.push(`# ${conv.name}`);
  lines.push(`# 导出时间: ${new Date().toLocaleString('zh-CN')}`);
  lines.push('');

  for (const msg of conv.chat_messages) {
    const isHuman = msg.sender === 'human';
    const name = isHuman ? settings.humanName : settings.claudeName;

    let timestamp = null;
    const parts = [];

    for (const block of msg.content) {
      if (block.type === 'thinking' && block.thinking) {
        parts.push(`[思考过程]\n${block.thinking}\n[/思考过程]`);
      }
      if (block.type === 'text' && block.text) {
        parts.push(block.text);
      }
      if (block.stop_timestamp) timestamp = block.stop_timestamp;
      else if (block.start_timestamp && !timestamp) timestamp = block.start_timestamp;
    }
    if (!timestamp) timestamp = msg.created_at;

    const timeStr = timestamp ? fmtDate(timestamp) : '';
    lines.push(`[${name}] ${timeStr}`);
    lines.push(parts.join('\n\n'));
    lines.push('');
  }

  return lines.join('\n');
}

function sanitizeFilename(name) {
  return name.replace(/[\\/:*?"<>|]/g, '_').substring(0, 80);
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 100);
}

function exportSingle(idx) {
  const conv = conversations[idx];
  const txt = convToTxt(conv);
  const blob = new Blob([txt], { type: 'text/plain;charset=utf-8' });
  downloadBlob(blob, `${sanitizeFilename(conv.name)}.txt`);
  toast('导出成功 ✓');
}

async function exportMultiple(indices) {
  if (indices.length === 0) return;
  if (indices.length <= 4) {
    // Individual downloads
    indices.forEach((i) => exportSingle(i));
    return;
  }
  // ZIP
  toast('正在打包...');
  const zip = new JSZip();
  indices.forEach((i) => {
    const conv = conversations[i];
    const txt = convToTxt(conv);
    zip.file(`${sanitizeFilename(conv.name)}.txt`, txt);
  });
  const blob = await zip.generateAsync({ type: 'blob' });
  downloadBlob(blob, `Claude对话导出_${fmtDateShort(new Date().toISOString())}.zip`);
  toast(`已打包 ${indices.length} 个对话 ✓`);
}

// ── Search ─────────────────────────────────────────────
let searchMode = 'content'; // 'content' or 'title'

function performSearch(query) {
  const q = query.trim().toLowerCase();
  if (!q) {
    hideSearch();
    return;
  }

  if (searchMode === 'title') {
    performTitleSearch(q, query);
  } else {
    performContentSearch(q, query);
  }
}

function performContentSearch(q, rawQuery) {
  const results = [];
  conversations.forEach((conv, ci) => {
    conv.chat_messages.forEach((msg) => {
      for (const block of msg.content) {
        const text = block.type === 'text' ? block.text : (block.type === 'thinking' ? block.thinking : '');
        if (!text) continue;
        const lower = text.toLowerCase();
        const pos = lower.indexOf(q);
        if (pos === -1) continue;

        // Extract snippet around match
        const start = Math.max(0, pos - 30);
        const end = Math.min(text.length, pos + q.length + 50);
        let snippet = (start > 0 ? '...' : '') + text.substring(start, end) + (end < text.length ? '...' : '');
        // Highlight
        const highlighted = escHtml(snippet).replace(
          new RegExp(escHtml(rawQuery).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'),
          (m) => `<mark>${m}</mark>`
        );

        const ts = block.stop_timestamp || block.start_timestamp || msg.created_at;
        results.push({ convIdx: ci, convName: conv.name, html: highlighted, time: fmtDate(ts), type: block.type });
        break; // One result per message
      }
    });
  });

  showSearchResults(results);
}

function performTitleSearch(q, rawQuery) {
  const results = [];
  conversations.forEach((conv, ci) => {
    const lower = conv.name.toLowerCase();
    if (lower.indexOf(q) === -1) return;

    const highlighted = escHtml(conv.name).replace(
      new RegExp(escHtml(rawQuery).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'),
      (m) => `<mark>${m}</mark>`
    );

    const first = fmtDateShort(getFirstTimestamp(conv));
    const last = fmtDateShort(getLastTimestamp(conv));
    const dateRange = first === last ? first : `${first} ~ ${last}`;

    results.push({
      convIdx: ci,
      convName: conv.name,
      html: highlighted,
      time: `${conv.chat_messages.length} 条消息 · ${dateRange}`,
      type: 'title',
    });
  });

  showSearchResults(results);
}

function showSearchResults(results) {
  // Switch tab to search
  $$('.tab').forEach((t) => t.classList.remove('active'));
  $$('.tab-content').forEach((t) => t.classList.remove('active'));
  $('#tab-search').classList.add('active');

  const container = $('#search-results');
  if (results.length === 0) {
    container.innerHTML = '<div class="search-empty">没有找到匹配的内容</div>';
    return;
  }

  container.innerHTML = results.map((r) => `
    <div class="search-result-item" data-idx="${r.convIdx}">
      ${r.type === 'title'
        ? `<div class="search-result-text" style="font-weight:500">${r.html}</div>`
        : `<div class="search-result-conv">${escHtml(r.convName)}</div>
           <div class="search-result-text">${r.html}</div>`
      }
      <div class="search-result-meta">${r.time}${r.type === 'thinking' ? ' · 思考过程' : ''}</div>
    </div>
  `).join('');

  container.querySelectorAll('.search-result-item').forEach((el) => {
    el.addEventListener('click', () => openChat(parseInt(el.dataset.idx)));
  });
}

function hideSearch() {
  // Restore previous tab
  $$('.tab-content').forEach((t) => t.classList.remove('active'));
  const activeTab = $('.tab.active');
  if (activeTab) {
    $(`#tab-${activeTab.dataset.tab}`).classList.add('active');
  } else {
    // Default to list
    $$('.tab')[0].classList.add('active');
    $('#tab-list').classList.add('active');
  }
}

// ── Stats ──────────────────────────────────────────────
let dayCounts = {};       // global: { 'YYYY-MM-DD': count }
let chartCurrentMonth = null; // Date object (first day of month)
let chartMonths = [];     // available months sorted
let chartBarRects = [];   // for click detection

function renderStats() {
  buildDayCounts();
  // Don't render chart now — it will render when tab becomes visible
  renderWordCloud();
  renderOverview();
}

function buildDayCounts() {
  dayCounts = {};
  conversations.forEach((conv) => {
    conv.chat_messages.forEach((msg) => {
      const ts = msg.content?.[0]?.start_timestamp || msg.created_at;
      if (!ts) return;
      const day = fmtDateShort(ts);
      dayCounts[day] = (dayCounts[day] || 0) + 1;
    });
  });

  // Collect unique months
  const monthSet = new Set();
  Object.keys(dayCounts).forEach((d) => monthSet.add(d.substring(0, 7))); // 'YYYY-MM'
  chartMonths = [...monthSet].sort();
  if (chartMonths.length > 0) {
    chartCurrentMonth = chartMonths[chartMonths.length - 1]; // default to latest month
  }
}

function renderDailyChart() {
  if (!chartCurrentMonth) return;

  const canvas = $('#chart-daily');
  const container = canvas.parentElement;

  // Ensure container is visible and has width
  const containerW = container.clientWidth;
  if (containerW === 0) return; // still hidden, bail

  // Update month label
  const [y, m] = chartCurrentMonth.split('-');
  $('#chart-month-label').textContent = `${y}年${parseInt(m)}月`;

  // Update button states
  const curIdx = chartMonths.indexOf(chartCurrentMonth);
  $('#chart-prev').disabled = curIdx <= 0;
  $('#chart-next').disabled = curIdx >= chartMonths.length - 1;

  // Build days for this month
  const year = parseInt(y);
  const month = parseInt(m);
  const daysInMonth = new Date(year, month, 0).getDate();
  const monthDays = [];
  for (let d = 1; d <= daysInMonth; d++) {
    const key = `${y}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    monthDays.push({ day: d, key, count: dayCounts[key] || 0 });
  }

  // Canvas setup
  const ctx = canvas.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  const W = containerW;
  const H = 200;
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  canvas.style.width = W + 'px';
  canvas.style.height = H + 'px';
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.scale(dpr, dpr);

  const maxVal = Math.max(...monthDays.map((d) => d.count), 1);
  const padding = { top: 15, right: 12, bottom: 28, left: 30 };
  const chartW = W - padding.left - padding.right;
  const chartH = H - padding.top - padding.bottom;
  const totalBars = daysInMonth;
  const gap = 3;
  const barW = Math.max(3, (chartW - gap * (totalBars + 1)) / totalBars);

  // Clear
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, W, H);

  // Grid lines
  ctx.strokeStyle = '#F0E4D8';
  ctx.lineWidth = 0.5;
  for (let i = 0; i <= 4; i++) {
    const gy = padding.top + (chartH / 4) * i;
    ctx.beginPath();
    ctx.moveTo(padding.left, gy);
    ctx.lineTo(W - padding.right, gy);
    ctx.stroke();
  }

  // Y axis labels
  ctx.fillStyle = '#9C8B78';
  ctx.font = '9px "Noto Sans SC", sans-serif';
  ctx.textAlign = 'right';
  for (let i = 0; i <= 4; i++) {
    const val = Math.round(maxVal * (4 - i) / 4);
    const gy = padding.top + (chartH / 4) * i;
    ctx.fillText(val, padding.left - 5, gy + 3);
  }

  // Bars
  chartBarRects = [];
  monthDays.forEach((d, i) => {
    const x = padding.left + gap + i * (barW + gap);
    const h = d.count > 0 ? Math.max(2, (d.count / maxVal) * chartH) : 0;
    const by = padding.top + chartH - h;

    chartBarRects.push({ x, y: by, w: barW, h, day: d.day, count: d.count, key: d.key });

    if (d.count > 0) {
      const grad = ctx.createLinearGradient(x, by, x, padding.top + chartH);
      grad.addColorStop(0, '#D4A0A0');
      grad.addColorStop(1, '#F0D4D4');
      ctx.fillStyle = grad;

      const r = Math.min(barW / 2, 3);
      ctx.beginPath();
      ctx.moveTo(x, padding.top + chartH);
      ctx.lineTo(x, by + r);
      ctx.quadraticCurveTo(x, by, x + r, by);
      ctx.lineTo(x + barW - r, by);
      ctx.quadraticCurveTo(x + barW, by, x + barW, by + r);
      ctx.lineTo(x + barW, padding.top + chartH);
      ctx.fill();
    } else {
      // Thin baseline for zero days
      ctx.fillStyle = '#F0E4D8';
      ctx.fillRect(x, padding.top + chartH - 1, barW, 1);
    }

    // X label: show 1, 5, 10, 15, 20, 25, last day
    const showLabel = [1, 5, 10, 15, 20, 25, daysInMonth].includes(d.day);
    if (showLabel) {
      ctx.fillStyle = '#9C8B78';
      ctx.font = '9px "Noto Sans SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(d.day, x + barW / 2, H - padding.bottom + 14);
    }
  });
}

function setupChartEvents() {
  // Month navigation
  $('#chart-prev').addEventListener('click', () => {
    const idx = chartMonths.indexOf(chartCurrentMonth);
    if (idx > 0) {
      chartCurrentMonth = chartMonths[idx - 1];
      renderDailyChart();
      $('#chart-tooltip').hidden = true;
    }
  });
  $('#chart-next').addEventListener('click', () => {
    const idx = chartMonths.indexOf(chartCurrentMonth);
    if (idx < chartMonths.length - 1) {
      chartCurrentMonth = chartMonths[idx + 1];
      renderDailyChart();
      $('#chart-tooltip').hidden = true;
    }
  });

  // Click on canvas for tooltip
  $('#chart-daily').addEventListener('click', (e) => {
    const canvas = e.target;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / (canvas.clientWidth * (window.devicePixelRatio || 1));
    const clickX = (e.clientX - rect.left);
    const clickY = (e.clientY - rect.top);

    let hit = null;
    for (const bar of chartBarRects) {
      if (clickX >= bar.x && clickX <= bar.x + bar.w + 2) {
        hit = bar;
        break;
      }
    }

    const tooltip = $('#chart-tooltip');
    if (hit) {
      tooltip.textContent = `${hit.key.substring(5)}（${hit.day}日）：${hit.count} 条消息`;
      tooltip.hidden = false;
    } else {
      tooltip.hidden = true;
    }
  });
}

function renderWordCloud() {
  const container = $('#word-cloud');
  container.innerHTML = '';

  // Collect all text from human messages
  const allText = [];
  conversations.forEach((conv) => {
    conv.chat_messages.forEach((msg) => {
      for (const block of msg.content) {
        if (block.type === 'text' && block.text) allText.push(block.text);
      }
    });
  });

  const combined = allText.join('');

  // Simple Chinese frequency analysis: extract 2-4 char segments
  const freq = {};
  const stopWords = new Set([
    '的是', '了吗', '在的', '我的', '你的', '是的', '不是', '这个', '那个',
    '什么', '怎么', '可以', '没有', '一个', '不了', '就是', '这样', '那样',
    '因为', '所以', '但是', '如果', '虽然', '已经', '还是', '或者', '而且',
    '不过', '只是', '然后', '当然', '觉得', '知道', '应该', '需要', '一下',
    '自己', '他们', '我们', '你们', '它们', '这里', '那里', '可能', '现在',
    '时候', '关于', '有的', '他的', '她的',
  ]);

  // Use character n-gram approach
  for (let len = 2; len <= 4; len++) {
    for (let i = 0; i <= combined.length - len; i++) {
      const gram = combined.substring(i, i + len);
      // Only Chinese chars
      if (!/^[\u4e00-\u9fff]+$/.test(gram)) continue;
      if (stopWords.has(gram)) continue;
      freq[gram] = (freq[gram] || 0) + 1;
    }
  }

  // Filter and sort
  const sorted = Object.entries(freq)
    .filter(([, c]) => c >= 3)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 40);

  if (sorted.length === 0) {
    container.innerHTML = '<div class="search-empty">数据不足</div>';
    return;
  }

  // Deduplicate substrings: if "机器学习" contains "机器" and "学习", prefer longer
  const final = [];
  for (const [word, count] of sorted) {
    let isSubOf = false;
    for (const [w2] of sorted) {
      if (w2 !== word && w2.includes(word) && freq[w2] >= count * 0.6) {
        isSubOf = true;
        break;
      }
    }
    if (!isSubOf) final.push([word, count]);
    if (final.length >= 25) break;
  }

  final.forEach(([word, count], i) => {
    const tag = document.createElement('span');
    tag.className = 'word-tag' + (i === 0 ? ' rank-1' : i < 3 ? ' rank-2' : '');
    tag.textContent = `${word} (${count})`;
    container.appendChild(tag);
  });
}

function renderOverview() {
  const container = $('#stats-overview');
  let totalMsgs = 0;
  let totalChars = 0;
  let humanMsgs = 0;
  let claudeMsgs = 0;

  conversations.forEach((conv) => {
    totalMsgs += conv.chat_messages.length;
    conv.chat_messages.forEach((msg) => {
      if (msg.sender === 'human') humanMsgs++;
      else claudeMsgs++;
      for (const c of msg.content) {
        if (c.text) totalChars += c.text.length;
        if (c.thinking) totalChars += c.thinking.length;
      }
    });
  });

  container.innerHTML = `
    <div class="stat-card"><div class="stat-value">${conversations.length}</div><div class="stat-label">对话数</div></div>
    <div class="stat-card"><div class="stat-value">${totalMsgs}</div><div class="stat-label">总消息数</div></div>
    <div class="stat-card"><div class="stat-value">${humanMsgs}</div><div class="stat-label">我的消息</div></div>
    <div class="stat-card"><div class="stat-value">${claudeMsgs}</div><div class="stat-label">Claude 的消息</div></div>
    <div class="stat-card"><div class="stat-value">${totalChars.toLocaleString()}</div><div class="stat-label">总字符数</div></div>
    <div class="stat-card"><div class="stat-value">${totalMsgs > 0 ? Math.round(totalChars / totalMsgs).toLocaleString() : 0}</div><div class="stat-label">平均每条字符</div></div>
  `;
}

// ── Settings UI ────────────────────────────────────────
function initSettings() {
  $('#input-human-name').value = settings.humanName;
  $('#input-claude-name').value = settings.claudeName;
  renderAvatarPreview('human');
  renderAvatarPreview('claude');
}

function renderAvatarPreview(who) {
  const el = $(`#avatar-${who}-preview`);
  const avatar = who === 'human' ? settings.humanAvatar : settings.claudeAvatar;
  const emoji = who === 'human' ? settings.humanEmoji : settings.claudeEmoji;
  if (avatar) {
    el.innerHTML = `<img src="${avatar}">`;
  } else {
    el.textContent = emoji;
    el.querySelector('img')?.remove();
  }
}

function setupSettingsEvents() {
  // Upload avatar
  ['human', 'claude'].forEach((who) => {
    $(`#avatar-${who}-upload`).addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        if (who === 'human') settings.humanAvatar = ev.target.result;
        else settings.claudeAvatar = ev.target.result;
        renderAvatarPreview(who);
      };
      reader.readAsDataURL(file);
    });

    // Preset toggle
    $(`#btn-${who}-preset`).addEventListener('click', () => {
      const picker = $(`#${who}-preset-picker`);
      picker.hidden = !picker.hidden;
    });

    // Preset pick
    $$(`#${who}-preset-picker .preset-option`).forEach((opt) => {
      opt.addEventListener('click', () => {
        const emoji = opt.dataset.emoji;
        if (who === 'human') { settings.humanEmoji = emoji; settings.humanAvatar = null; }
        else { settings.claudeEmoji = emoji; settings.claudeAvatar = null; }
        // Highlight
        $$(`#${who}-preset-picker .preset-option`).forEach((o) => o.classList.remove('selected'));
        opt.classList.add('selected');
        renderAvatarPreview(who);
      });
    });
  });

  // Save
  $('#btn-save-settings').addEventListener('click', () => {
    settings.humanName = $('#input-human-name').value.trim() || '我';
    settings.claudeName = $('#input-claude-name').value.trim() || 'Claude';
    saveSettings();
    toast('设置已保存 ✓');
    showView('main');
    renderList(conversations); // Re-render with new names
  });
}

// ── Init ───────────────────────────────────────────────
function init() {
  // File upload
  $('#file-input').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const json = JSON.parse(ev.target.result);
        conversations = parseConversations(json);
        renderList(conversations);
        renderStats();
        showView('main');
        toast(`已加载 ${conversations.length} 个对话`);
      } catch (err) {
        toast('文件解析失败: ' + err.message);
      }
    };
    reader.readAsText(file);
  });

  // Tab switching
  $$('.tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      $$('.tab').forEach((t) => t.classList.remove('active'));
      $$('.tab-content').forEach((t) => t.classList.remove('active'));
      tab.classList.add('active');
      $(`#tab-${tab.dataset.tab}`).classList.add('active');
      // Render chart when stats tab becomes visible
      if (tab.dataset.tab === 'stats') {
        requestAnimationFrame(() => renderDailyChart());
      }
    });
  });

  // Search
  let searchTimer;
  $('#search-input').addEventListener('input', (e) => {
    const val = e.target.value;
    $('#search-clear').hidden = !val;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => performSearch(val), 300);
  });
  $('#search-clear').addEventListener('click', () => {
    $('#search-input').value = '';
    $('#search-clear').hidden = true;
    hideSearch();
  });

  // Search mode chips
  $$('.search-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      $$('.search-chip').forEach((c) => c.classList.remove('active'));
      chip.classList.add('active');
      searchMode = chip.dataset.mode;
      // Update placeholder
      $('#search-input').placeholder = searchMode === 'title' ? '搜索对话标题...' : '搜索对话内容...';
      // Re-run search if there's existing input
      const val = $('#search-input').value;
      if (val.trim()) performSearch(val);
    });
  });

  // Select all
  $('#select-all').addEventListener('change', (e) => {
    $$('.conv-check').forEach((cb) => cb.checked = e.target.checked);
    updateExportBtn();
  });

  // Export selected
  $('#btn-export-selected').addEventListener('click', () => {
    const indices = $$('.conv-check:checked').map((cb) => parseInt(cb.dataset.idx));
    exportMultiple(indices);
  });

  // Export all
  $('#btn-export-all').addEventListener('click', () => {
    exportMultiple(conversations.map((_, i) => i));
  });

  // Export single from chat view
  $('#btn-export-single').addEventListener('click', () => {
    const idx = parseInt($('#chat-messages').dataset.convIdx);
    exportSingle(idx);
  });

  // Navigation
  $('#btn-back').addEventListener('click', () => showView('main'));
  $('#btn-settings').addEventListener('click', () => { initSettings(); showView('settings'); });
  $('#btn-back-settings').addEventListener('click', () => showView('main'));
  $('#btn-reload').addEventListener('click', () => {
    conversations = [];
    $('#file-input').value = '';
    showView('upload');
  });

  // Settings events
  setupSettingsEvents();

  // Chart events (month nav + tooltip)
  setupChartEvents();

  // PWA
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

document.addEventListener('DOMContentLoaded', init);
