import Foundation
import WebKit

struct ReaderBlock: Codable, Equatable, Identifiable {
    enum Kind: String, Codable { case heading, paragraph, quote, item, code, image }
    var kind: Kind
    var text: String
    var src: String?
    var level: Int?
    var id: Int = 0

    enum CodingKeys: String, CodingKey { case kind, text, src, level }
}

struct ReaderArticle: Codable, Equatable {
    var title: String
    var byline: String?
    var site: String?
    var blocks: [ReaderBlock]

    var wordCount: Int {
        blocks.filter { $0.kind != .image }.reduce(0) { $0 + $1.text.split(whereSeparator: \.isWhitespace).count }
    }

    /// About 230 words a minute, at least one minute.
    var readingMinutes: Int { max(1, Int((Double(wordCount) / 230).rounded())) }

    /// Enough real text to be worth a reader view.
    var isReadable: Bool {
        let paragraphs = blocks.filter { $0.kind == .paragraph && $0.text.count >= 40 }
        let chars = blocks.filter { $0.kind == .paragraph }.reduce(0) { $0 + $1.text.count }
        return paragraphs.count >= 2 && chars >= 400
    }

    /// The article as plain text (used for Lumen AI).
    var plainText: String {
        ([title] + blocks.filter { $0.kind != .image }.map(\.text)).joined(separator: "\n\n")
    }

    /// Tidies what the page gave us: collapses whitespace, drops empty blocks and a heading that repeats the title,
    /// joins neighbouring duplicates, keeps only http(s) images, and numbers the blocks.
    func cleaned() -> ReaderArticle {
        var out: [ReaderBlock] = []
        let normTitle = ReaderArticle.collapse(title).lowercased()
        for var b in blocks {
            b.text = b.kind == .code ? b.text.trimmingCharacters(in: .newlines)
                : ReaderArticle.collapse(ReaderArticle.stripMarkers(b.text))
            switch b.kind {
            case .image:
                guard let src = b.src, let u = URL(string: src), ["http", "https"].contains(u.scheme?.lowercased() ?? "")
                else { continue }
            default:
                if b.text.isEmpty { continue }
                if b.kind == .heading, b.text.lowercased() == normTitle { continue }
            }
            if let last = out.last, last.kind == b.kind, last.text == b.text, last.src == b.src { continue }
            b.id = out.count
            out.append(b)
        }
        var a = self
        a.title = ReaderArticle.collapse(title)
        a.byline = byline.map(ReaderArticle.collapse).flatMap { $0.isEmpty ? nil : $0 }
        a.site = site.map(ReaderArticle.collapse).flatMap { $0.isEmpty ? nil : $0 }
        a.blocks = out
        return a
    }

    /// Drops reference markers such as "[12]", "[a]", "[citation needed]" and "[edit]".
    static func stripMarkers(_ s: String) -> String {
        s.replacingOccurrences(of: #"\s?\[(?:\d+|[a-z]|citation needed|note \d+|edit)\]"#, with: "",
                               options: [.regularExpression, .caseInsensitive])
    }

    static func collapse(_ s: String) -> String {
        s.split(whereSeparator: { $0.isWhitespace }).joined(separator: " ")
    }

    static func decode(_ json: String) -> ReaderArticle? {
        guard let data = json.data(using: .utf8),
              let a = try? JSONDecoder().decode(ReaderArticle.self, from: data) else { return nil }
        return a.cleaned()
    }
}

/// A small Readability-style extractor: scores the containers that hold the most paragraph text, picks the best,
/// and walks it in order, keeping headings, paragraphs, quotes, list items, code and images.
enum ReaderScript {
    static let source = #"""
    (function () {
      var NOISE = /(comment|footer|footnote|sidebar|sponsor|promo|related|share|social|newsletter|subscribe|advert|banner|cookie|popup|modal|nav|menu|breadcrumb|widget|outbrain|taboola|recommend)/i;
      var KEEP = /(article|body|content|entry|main|page|post|story|text)/i;
      function label(el) { return ((el.className && el.className.baseVal === undefined ? el.className : '') + ' ' + (el.id || '')); }
      function hidden(el) {
        // Collapsed sections (mobile Wikipedia and similar) are part of the story.
        if (/collaps|mf-section/i.test(label(el))) return false;
        if (el.hidden || el.getAttribute('aria-hidden') === 'true') return true;
        var s = window.getComputedStyle(el);
        return s && (s.display === 'none' || s.visibility === 'hidden');
      }
      function text(el) { return (el.textContent || '').replace(/\s+/g, ' ').trim(); }
      function linkDensity(el) {
        var t = text(el).length; if (!t) return 0;
        var l = 0; el.querySelectorAll('a').forEach(function (a) { l += text(a).length; });
        return l / t;
      }
      var scores = new Map();
      function add(el, n) { if (!el || el === document.documentElement) return; scores.set(el, (scores.get(el) || 0) + n); }
      document.querySelectorAll('p, pre, blockquote, td').forEach(function (p) {
        var t = text(p);
        if (t.length < 25) return;
        var s = 1 + (t.split(',').length - 1) + Math.min(Math.floor(t.length / 100), 3);
        add(p.parentElement, s);
        if (p.parentElement) add(p.parentElement.parentElement, s / 2);
      });
      function adjusted(el, s) {
        var l = label(el);
        if (NOISE.test(l) && !KEEP.test(l)) s *= 0.3;
        if (/^(ARTICLE|MAIN)$/.test(el.tagName)) s *= 1.3;
        return s * (1 - linkDensity(el));
      }
      var best = null, bestScore = 0;
      scores.forEach(function (s, el) {
        var a = adjusted(el, s);
        if (a > bestScore) { bestScore = a; best = el; }
      });
      if (!best) best = document.querySelector('article') || document.querySelector('main') || document.body;
      // Climb when the article is split across siblings (sections of one story).
      for (var k = 0; k < 3 && best !== document.body && best.parentElement; k++) {
        var parent = best.parentElement, strong = 0;
        for (var sib = parent.firstElementChild; sib; sib = sib.nextElementSibling) {
          if (sib !== best && scores.has(sib) && adjusted(sib, scores.get(sib)) >= Math.max(3, bestScore * 0.2)) strong++;
        }
        if (!strong) break;
        best = parent;
      }
      // Well-known article bodies (schema.org, MediaWiki) hold the whole story.
      var known = document.querySelector('[itemprop="articleBody"], #mw-content-text .mw-parser-output');
      if (known && known.contains(best)) best = known;
      var art = best.closest && best.closest('article');
      if (art && text(art).length < text(best).length * 3) best = art;

      var blocks = [];
      function push(kind, el, extra) {
        var b = { kind: kind, text: extra && extra.text !== undefined ? extra.text : text(el) };
        if (extra && extra.src) b.src = extra.src;
        if (extra && extra.level) b.level = extra.level;
        blocks.push(b);
      }
      function walk(el) {
        for (var c = el.firstElementChild; c; c = c.nextElementSibling) {
          var tag = c.tagName;
          if (/^(SCRIPT|STYLE|NOSCRIPT|IFRAME|FORM|BUTTON|INPUT|SELECT|TEXTAREA|NAV|ASIDE|FOOTER|SVG|CANVAS|VIDEO|AUDIO)$/.test(tag)) continue;
          if (hidden(c)) continue;
          var l = label(c);
          if (NOISE.test(l) && !KEEP.test(l) && text(c).length < 600) continue;
          if (/^H[1-6]$/.test(tag)) { push('heading', c, { level: +tag[1] }); continue; }
          if (tag === 'P') {
            if (linkDensity(c) > 0.6 && text(c).length < 200) continue;
            var img = c.querySelector('img');
            if (img && text(c).length < 2) { pushImage(img); continue; }
            push('paragraph', c); continue;
          }
          if (tag === 'BLOCKQUOTE') { push('quote', c); continue; }
          if (tag === 'PRE') { push('code', c, { text: c.textContent || '' }); continue; }
          if (tag === 'LI') { if (linkDensity(c) < 0.6) push('item', c); continue; }
          if (tag === 'IMG') { pushImage(c); continue; }
          if (tag === 'FIGURE') {
            var fi = c.querySelector('img'); if (fi) pushImage(fi);
            var cap = c.querySelector('figcaption'); if (cap && text(cap)) push('quote', cap);
            continue;
          }
          if (tag === 'TABLE' && linkDensity(c) > 0.4) continue;
          walk(c);
        }
      }
      function pushImage(img) {
        var src = img.currentSrc || img.src || img.getAttribute('data-src') || '';
        var w = img.naturalWidth || parseInt(img.getAttribute('width') || '0', 10);
        if (!src || (w && w < 200)) return;
        push('image', img, { text: img.alt || '', src: src });
      }
      walk(best);
      if (blocks.filter(function (b) { return b.kind === 'paragraph'; }).length === 0 && best !== document.body) {
        blocks = []; walk(document.body);
      }
      function meta(n) {
        var m = document.querySelector('meta[property="' + n + '"], meta[name="' + n + '"]');
        return m ? (m.getAttribute('content') || '') : '';
      }
      var h1 = document.querySelector('h1');
      var h1t = h1 ? text(h1) : '';
      var title = meta('og:title') || document.title || h1t;
      // "Aurora - Wikipedia" becomes "Aurora" when the page's own heading says so.
      if (h1t.length > 2 && title.indexOf(h1t) !== -1) title = h1t;
      var byline = meta('author') || meta('article:author') || '';
      if (/^https?:/.test(byline)) byline = '';
      var bl = document.querySelector('[rel="author"], .byline, .author');
      if (!byline && bl) byline = text(bl).slice(0, 80);
      return JSON.stringify({ title: title, byline: byline, site: meta('og:site_name') || location.hostname.replace(/^www\./, ''), blocks: blocks.slice(0, 1500) });
    })();
    """#

    @MainActor
    static func extract(from webView: WKWebView) async -> ReaderArticle? {
        guard let result = try? await webView.evaluateJavaScript(source) as? String else { return nil }
        return ReaderArticle.decode(result)
    }
}
