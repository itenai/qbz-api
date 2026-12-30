// =====================================================================
// EDIT THIS LINE TO MATCH YOUR SERVER URL
// =====================================================================
var API_BASE = "https://qbz-mirror.fly.dev";
// =====================================================================

function call(path, options) {
  options = options || {};
  try {
    return myspoti.http.get(API_BASE + path, {
      headers: options.headers || {},
      timeout: options.timeout || 12000
    });
  } catch (e) {
    myspoti.log('http threw: ' + e.message);
    return { ok: false, status: 0, body: '', headers: {},
             json: function () { return null; } };
  }
}

function findQobuzTrack(t) {
  if (t.isrc) {
    var r = call('/qobuz/tracks/find-by-isrc/' + encodeURIComponent(t.isrc));
    if (r.ok) return r.json();
  }
  var r2 = call('/qobuz/search/tracks?' +
                myspoti.query({ q: t.title + ' ' + t.artist, limit: 5 }));
  if (!r2.ok) return null;
  var d2 = r2.json();
  var items2 = (d2 && d2.tracks && d2.tracks.items) || [];
  return items2.length ? items2[0] : null;
}

function formatId(label, fallback) {
  var m = /\((\d+)\)\s*$/.exec(label || '');
  return m ? m[1] : String(fallback);
}

function parseLrc(lrc) {
  var out = [];
  var rows = String(lrc).split(/\r?\n/);
  var tag = /\[(\d{1,3}):(\d{1,2}(?:\.\d{1,3})?)\]/g;
  for (var i = 0; i < rows.length; i++) {
    var line = rows[i];
    var times = [];
    var m;
    tag.lastIndex = 0;
    while ((m = tag.exec(line)) !== null) {
      times.push((parseInt(m[1], 10) * 60 + parseFloat(m[2])) * 1000);
    }
    var text = line.replace(tag, '').trim();
    if (!text || !times.length) continue;
    for (var j = 0; j < times.length; j++) {
      out.push({ time: Math.round(times[j]), text: text });
    }
  }
  out.sort(function (a, b) { return a.time - b.time; });
  return out;
}

function qualityLabel(depth, rate, fmt) {
  if (fmt === '5') return 'MP3 · 320 kbps';
  var parts = ['FLAC'];
  if (depth) parts.push(depth + '-bit');
  if (rate) parts.push((rate / 1000).toFixed(1).replace(/\.0$/, '') + ' kHz');
  return parts.join(' · ');
}

// ---------------------------------------------------------------------------
// Hooks
// ---------------------------------------------------------------------------
myspoti.provide('lyrics', function (track) {
  var qt = findQobuzTrack(track);
  if (!qt) return null;
  var r = call('/qobuz/tracks/' + encodeURIComponent(qt.id) + '/lyrics');
  if (!r.ok) return null;
  var body = r.json();
  if (!body) return null;
  if (body.subtitles) {
    var lines = parseLrc(body.subtitles);
    if (lines.length) return { provider: 'Qobuz', synced: true, lines: lines };
  }
  if (body.lyrics) return { provider: 'Qobuz', plain: body.lyrics };
  return null;
});

myspoti.provide('audio-source', function (track) {
  var qt = findQobuzTrack(track);
  if (!qt) return null;
  
  // Orpheon handles the perNetwork logic automatically here!
  var fmt = formatId(myspoti.settings.get('quality'), 6);
  
  var r = call('/qobuz/tracks/' + encodeURIComponent(qt.id) +
               '/file-url?format_id=' + fmt, { timeout: 14000 });
  if (!r.ok) return null;
  var body = r.json();
  if (!body || !body.url) return null;
  var answer = {
    url: body.url,
    mimeType: body.mime_type || undefined,
    durationMs: body.duration ? body.duration * 1000 : undefined,
    codec: fmt === '5' ? 'mp3' : 'flac',
    bitDepth: body.bit_depth,
    sampleRate: body.sample_rate,
    source: qualityLabel(body.bit_depth, body.sample_rate, fmt)
  };
  if (myspoti.features && myspoti.features.indexOf('audio.expires') >= 0) {
    answer.expiresInMs = 5 * 60 * 1000;
  }
  return answer;
});

myspoti.provide('download-source', function (track) {
  var qt = findQobuzTrack(track);
  if (!qt) return null;
  
  var fmt = formatId(myspoti.settings.get('dlQuality'), 6);
  
  var r = call('/qobuz/tracks/' + encodeURIComponent(qt.id) +
               '/file-url?format_id=' + fmt, { timeout: 28000 });
  if (!r.ok) return null;
  var body = r.json();
  if (!body || !body.url) return null;
  return [{
    url: body.url,
    format: fmt === '5' ? 'mp3' : 'flac',
    bitDepth: body.bit_depth,
    sampleRate: body.sample_rate,
    provider: 'Qobuz',
    isrcMatched: !!(track.isrc && qt.isrc &&
                    qt.isrc.toUpperCase() === track.isrc.toUpperCase())
  }];
});
