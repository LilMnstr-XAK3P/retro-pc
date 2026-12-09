/* Time: a Clock that knows the machine's time zone, plus `date` with the full strftime set.
   (timedatectl and friends are added in cmd-system.js and use the same Clock.) */
'use strict';

const Clock = {
  DEFAULT_TZ: 'America/New_York',
  tz(shell) { return (shell && shell.sys && shell.sys.timezone) || this.DEFAULT_TZ; },
  now(shell) { return Date.now() + ((shell && shell.sys && shell.sys.clockOffset) || 0); },

  // calendar fields of `ms` as seen in zone `tz`
  parts(ms, tz) {
    const d = new Date(ms);
    let dtf;
    try {
      dtf = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric', weekday: 'short', timeZoneName: 'short' });
    } catch (e) { dtf = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric', weekday: 'short', timeZoneName: 'short' }); tz = 'UTC'; }
    const o = {};
    for (const p of dtf.formatToParts(d)) o[p.type] = p.value;
    const wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(o.weekday);
    const year = parseInt(o.year, 10), month = parseInt(o.month, 10), day = parseInt(o.day, 10);
    const hour = parseInt(o.hour, 10) % 24, minute = parseInt(o.minute, 10), second = parseInt(o.second, 10);
    // utc offset in minutes
    const asUtc = Date.UTC(year, month - 1, day, hour, minute, second);
    const offsetMin = Math.round((asUtc - Math.floor(ms / 1000) * 1000) / 60000);
    let abbr = (o.timeZoneName || 'UTC').replace(/^GMT$/, 'UTC');
    if (/^GMT[+-]/.test(abbr)) abbr = (offsetMin >= 0 ? '+' : '-') + String(Math.floor(Math.abs(offsetMin) / 60)).padStart(2, '0');
    return { year, month, day, hour, minute, second, wd, offsetMin, abbr, ms, tz };
  },

  isoWeek(p) {
    const d = new Date(Date.UTC(p.year, p.month - 1, p.day));
    const dayNum = (d.getUTCDay() + 6) % 7;
    d.setUTCDate(d.getUTCDate() - dayNum + 3);
    const firstThu = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
    const week = 1 + Math.round(((d - firstThu) / 86400000 - 3 + ((firstThu.getUTCDay() + 6) % 7)) / 7);
    return { week, year: d.getUTCFullYear() };
  },
  dayOfYear(p) { return Math.floor((Date.UTC(p.year, p.month - 1, p.day) - Date.UTC(p.year, 0, 0)) / 86400000); },

  DAYS: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  MONTHS: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],

  format(fmt, ms, tz) {
    const p = this.parts(ms, tz);
    const pad = (n, w = 2, ch = '0') => String(n).padStart(w, ch);
    const tzoff = (colon) => { const a = Math.abs(p.offsetMin); return (p.offsetMin < 0 ? '-' : '+') + pad(Math.floor(a / 60)) + (colon ? ':' : '') + pad(a % 60); };
    const h12 = p.hour % 12 === 0 ? 12 : p.hour % 12;
    const f = (c) => {
      switch (c) {
        case 'a': return this.DAYS[p.wd].slice(0, 3); case 'A': return this.DAYS[p.wd];
        case 'b': case 'h': return this.MONTHS[p.month - 1].slice(0, 3); case 'B': return this.MONTHS[p.month - 1];
        case 'c': return `${f('a')} ${f('b')} ${pad(p.day, 2, ' ')} ${f('T')} ${p.year}`;
        case 'C': return pad(Math.floor(p.year / 100)); case 'd': return pad(p.day); case 'D': return `${pad(p.month)}/${pad(p.day)}/${pad(p.year % 100)}`;
        case 'e': return pad(p.day, 2, ' '); case 'F': return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
        case 'g': return pad(this.isoWeek(p).year % 100); case 'G': return String(this.isoWeek(p).year);
        case 'H': return pad(p.hour); case 'I': return pad(h12); case 'j': return pad(this.dayOfYear(p), 3);
        case 'k': return pad(p.hour, 2, ' '); case 'l': return pad(h12, 2, ' '); case 'm': return pad(p.month); case 'M': return pad(p.minute);
        case 'n': return '\n'; case 'N': return '000000000'; case 'p': return p.hour < 12 ? 'AM' : 'PM'; case 'P': return p.hour < 12 ? 'am' : 'pm';
        case 'r': return `${pad(h12)}:${pad(p.minute)}:${pad(p.second)} ${p.hour < 12 ? 'AM' : 'PM'}`; case 'R': return `${pad(p.hour)}:${pad(p.minute)}`;
        case 's': return String(Math.floor(ms / 1000)); case 'S': return pad(p.second); case 't': return '\t';
        case 'T': return `${pad(p.hour)}:${pad(p.minute)}:${pad(p.second)}`; case 'u': return String(p.wd === 0 ? 7 : p.wd); case 'w': return String(p.wd);
        case 'U': return pad(Math.floor((this.dayOfYear(p) + 6 - p.wd) / 7)); case 'V': return pad(this.isoWeek(p).week);
        case 'W': return pad(Math.floor((this.dayOfYear(p) + 6 - ((p.wd + 6) % 7)) / 7));
        case 'x': return f('D'); case 'X': return f('T'); case 'y': return pad(p.year % 100); case 'Y': return String(p.year);
        case 'z': return tzoff(false); case 'Z': return p.abbr; case '%': return '%';
      }
      return '%' + c;
    };
    return fmt.replace(/%([-_0^#]?)([a-zA-Z%])/g, (m, flag, c) => {
      let s = f(c);
      if (flag === '-') s = s.replace(/^[0 ]+(?=.)/, '');
      else if (flag === '_') s = s.replace(/^0+(?=.)/, (z) => ' '.repeat(z.length));
      else if (flag === '^') s = s.toUpperCase();
      return s;
    }).replace(/%:z/g, tzoff(true));
  },

  // a small parser for date -d strings
  parse(str, nowMs, tz) {
    const s = str.trim().toLowerCase();
    if (!s || s === 'now' || s === 'today') return nowMs;
    let m;
    if ((m = /^@(-?\d+)$/.exec(s))) return parseInt(m[1], 10) * 1000;
    const dayMs = 86400000;
    const startOfDay = (ms) => { const p = this.parts(ms, tz); return Date.UTC(p.year, p.month - 1, p.day) - p.offsetMin * 60000; };
    if (s === 'tomorrow') return nowMs + dayMs;
    if (s === 'yesterday') return nowMs - dayMs;
    if (s === 'midnight') return startOfDay(nowMs);
    if ((m = /^(?:\+)?(\d+)\s*(second|sec|minute|min|hour|day|week|month|year)s?(\s+ago)?$/.exec(s))) {
      const n = parseInt(m[1], 10) * (m[3] ? -1 : 1);
      const u = m[2];
      if (u === 'month' || u === 'year') { const d = new Date(nowMs); if (u === 'month') d.setUTCMonth(d.getUTCMonth() + n); else d.setUTCFullYear(d.getUTCFullYear() + n); return d.getTime(); }
      return nowMs + n * ({ second: 1000, sec: 1000, minute: 60000, min: 60000, hour: 3600000, day: dayMs, week: 7 * dayMs }[u]);
    }
    if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ t](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(s))) {
      const guess = Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
      const off = this.parts(guess, tz).offsetMin;
      return guess - off * 60000;
    }
    if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s))) {
      const guess = Date.UTC(+m[3], +m[1] - 1, +m[2]);
      return guess - this.parts(guess, tz).offsetMin * 60000;
    }
    const t = Date.parse(str);
    return isNaN(t) ? null : t;
  },
};
window.Clock = Clock;

(function () {
  register('date', async (ctx, args) => {
    const sh = ctx.shell;
    let utc = false, dateStr = null, fmt = null, iso = null, rfc = false, refFile = null, setStr = null;
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (a === '-u' || a === '--utc' || a === '--universal') utc = true;
      else if (a === '-d' || a === '--date') dateStr = args[++i];
      else if (a.startsWith('--date=')) dateStr = a.slice(7);
      else if (a === '-s' || a === '--set') setStr = args[++i];
      else if (a.startsWith('--set=')) setStr = a.slice(6);
      else if (a === '-r' || a === '--reference') refFile = args[++i];
      else if (a === '-R' || a === '--rfc-email') rfc = true;
      else if (a === '-I' || a.startsWith('-I') || a.startsWith('--iso-8601')) iso = (a.includes('=') ? a.split('=')[1] : a.length > 2 && a[0] === '-' && a[1] === 'I' ? a.slice(2) : 'date') || 'date';
      else if (a.startsWith('+')) fmt = a.slice(1);
      else if (/^\d{8,12}(\.\d\d)?$/.test(a)) setStr = a;
      else { ctx.err(`date: invalid date '${a}'\n`); return 1; }
    }
    const tz = utc ? 'UTC' : Clock.tz(sh);
    const nowMs = Clock.now(sh);
    if (setStr !== null) {
      if (ctx.user !== 'root') { ctx.err('date: cannot set date: Operation not permitted\n'); const t0 = Clock.parse(setStr, nowMs, tz); ctx.out(Clock.format('%a %b %e %H:%M:%S %Z %Y', t0 === null ? nowMs : t0, tz) + '\n'); return 1; }
      const t = Clock.parse(setStr, nowMs, tz);
      if (t === null) { ctx.err(`date: invalid date '${setStr}'\n`); return 1; }
      sh.sys.clockOffset = t - Date.now();
      ctx.out(Clock.format('%a %b %e %H:%M:%S %Z %Y', t, tz) + '\n');
      return 0;
    }
    let ms = nowMs;
    if (refFile) { const n = ctx.fs.lookup(ctx.fs.norm(refFile, ctx.cwd, ctx.env.HOME)); if (!n) { ctx.err(`date: ${refFile}: No such file or directory\n`); return 1; } ms = n.mtime; }
    if (dateStr !== null) { const t = Clock.parse(dateStr, nowMs, tz); if (t === null) { ctx.err(`date: invalid date '${dateStr}'\n`); return 1; } ms = t; }
    let out;
    if (iso) {
      out = iso === 'seconds' ? Clock.format('%Y-%m-%dT%H:%M:%S%:z', ms, tz) : iso === 'minutes' ? Clock.format('%Y-%m-%dT%H:%M%:z', ms, tz) : iso === 'hours' ? Clock.format('%Y-%m-%dT%H%:z', ms, tz) : Clock.format('%Y-%m-%d', ms, tz);
    } else if (rfc) out = Clock.format('%a, %d %b %Y %H:%M:%S %z', ms, tz);
    else if (fmt !== null) out = Clock.format(fmt, ms, tz);
    else out = Clock.format('%a %b %e %H:%M:%S %Z %Y', ms, tz);
    ctx.out(out + '\n');
    return 0;
  }, 'date - print or set the system date and time\n\nUsage: date [OPTION]... [+FORMAT]\n\n  +FORMAT      show the time in a custom format. Examples:\n               date +%F            2026-11-19\n               date +%T            14:05:09\n               date "+%Y-%m-%d %H:%M"\n               date +%s            seconds since 1970-01-01 UTC\n  -d STRING    display the time described by STRING instead of now (for example "tomorrow", "2 days ago")\n  -u           print Coordinated Universal Time (UTC)\n  -I           output the date in ISO 8601 format\n\nFORMAT codes: %Y year  %m month  %d day  %H hour  %M minute  %S second  %A weekday name  %B month name  %Z time zone');
})();
