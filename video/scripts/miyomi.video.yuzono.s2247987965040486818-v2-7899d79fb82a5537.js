/* SPDX-License-Identifier: Apache-2.0
 * Miyomi contributors: portable synchronous SDK v1 helpers, 2026.
 */
function absolute(base, value) {
    if (/^https:\/\//.test(value)) return value;
    if (/^\/\//.test(value)) return "https:" + value;
    if (/^[a-z]+:/i.test(value)) throw new Error("Unsupported URL scheme");
    var origin = /^(https:\/\/[^/]+)/.exec(base);
    if (!origin) throw new Error("HTTPS URL required");
    var path = value.charAt(0) === "/" ? value : base.replace(/[?#].*$/, "").replace(/[^/]*$/, "") + value;
    if (path.charAt(0) === "/") path = origin[1] + path;
    var pair = /^(https:\/\/[^/]+)([^?#]*)(.*)$/.exec(path), segments = [];
    pair[2].split("/").forEach(function (part) {
        if (part === "..") segments.pop();
        else if (part !== ".") segments.push(part);
    });
    return pair[1] + segments.join("/") + pair[3];
}
function requestText(url, headers) {
    var response = miyomi.request(url, "GET", headers || {}, null);
    if (!response.ok) throw new Error(response.error || ("HTTP " + response.status));
    return {body: response.body, url: response.finalUrl || url};
}
function requestJSON(url, headers) { return JSON.parse(requestText(url, headers).body); }
function nodes(html, selector) { return miyomi.queryAll(html, selector); }
function first(html, selector) { return nodes(html, selector)[0] || {text: "", html: "", attrs: {}}; }
function cleanDescription(html) {
    if (!html) return "";
    if (html.indexOf("<") < 0) return html;
    return nodes(html, "body").map(function (n) { return n.text; }).join(" ");
}

var CONFIG = {"baseUrl":"https://www.animegg.org","language":"en","variant":null};
/* SPDX-License-Identifier: Apache-2.0
 * Adapted from Yuzono AnimeGG.kt; see NOTICE.json. Modified for synchronous SDK v1.
 */
function ggHeaders() { return {Referer: CONFIG.baseUrl + "/"}; }
function ggDocument(path) { return requestText(absolute(CONFIG.baseUrl + "/", path), ggHeaders()); }
function ggCatalog(path, selector, searchMode, page) {
    if (page > 1) return {items: [], hasNextPage: false};
    var doc = ggDocument(path);
    var items = nodes(doc.body, selector).map(function (row) {
        var link = searchMode ? row : first(row.html, ".rightpop a");
        var title = searchMode ? first(row.html, ".first h2").text : link.text;
        if (!title || !link.attrs.href) return null;
        return {url: absolute(doc.url, link.attrs.href).replace(CONFIG.baseUrl, ""), title: title,
            coverUrl: absolute(doc.url, first(row.html, "img").attrs.src || "")};
    }).filter(function (item) { return item !== null; });
    return {items: items, hasNextPage: false};
}
function getPopular(page) { return ggCatalog("/popular-series?sortBy=hits&sortDirection=DESC&ongoing&limit=50&start=0", ".fea", false, page); }
function getLatest(page) { return ggCatalog("/popular-series?sortBy=createdAt&sortDirection=DESC&ongoing&limit=50&start=0", ".fea", false, page); }
function search(query, page) { return query.trim() ? ggCatalog("/search/?q=" + encodeURIComponent(query), ".mse", true, page) : getPopular(page); }
function getDetails(url) {
    var doc = ggDocument(url), status = "unknown";
    nodes(doc.body, ".infoami span").forEach(function (n) {
        if (n.text.indexOf("Status") >= 0) status = n.text.indexOf("Completed") >= 0 ? "completed" : n.text.indexOf("Ongoing") >= 0 ? "ongoing" : "unknown";
    });
    return {url: url, title: first(doc.body, ".media-body h1").text,
        coverUrl: absolute(doc.url, first(doc.body, ".media .media-object").attrs.src || ""),
        summary: first(doc.body, ".ptext").text, genres: nodes(doc.body, ".tagscat a").map(function (n) { return n.text; }), status: status};
}
function getEpisodes(url) {
    var doc = ggDocument(url);
    return nodes(doc.body, ".newmanga li div").map(function (row, idx) {
        var link = first(row.html, ".anm_det_pop"), label = first(row.html, ".anm_det_pop strong").text;
        var match = /(\d+(?:\.\d+)?)(?:-\d+(?:\.\d+)?)?$/.exec(label);
        var number = match ? Number(match[1]) : idx + 1, title = first(row.html, ".anititle").text;
        if (!link.attrs.href) throw new Error("Episode missing URL");
        return {url: absolute(doc.url, link.attrs.href).replace(CONFIG.baseUrl, ""),
            name: title.indexOf(String(number)) >= 0 ? title : "Episode " + number + " - " + title, number: number};
    });
}
function getStreams(url) {
    var doc = ggDocument(url), streams = [];
    ["subbed", "dubbed", "raw"].forEach(function (mode) {
        nodes(doc.body, "#" + mode + "-Animegg iframe").forEach(function (frame) {
            var embedUrl = absolute(doc.url, frame.attrs.src), embed = ggDocument(embedUrl);
            var script = nodes(embed.body, "script").map(function (n) { return n.html; }).filter(function (s) { return s.indexOf("var videoSources =") >= 0; })[0];
            if (!script) throw new Error("AnimeGG stream data absent");
            var value = script.split("var videoSources = ")[1].split(";")[0];
            var data = JSON.parse(value.replace(/([{,])\s*['"]?(\w+)['"]?\s*:/g, '$1"$2":'));
            data.forEach(function (video) {
                streams.push({url: absolute(embed.url, video.file), label: "[" + mode.toUpperCase() + "] AnimeGG:" + video.label,
                    quality: video.label, headers: {Referer: /^(https:\/\/[^/]+)/.exec(embed.url)[1] + "/"}});
            });
        });
    });
    var language = miyomi.getPref("preferred_language") || "[SUBBED]", quality = miyomi.getPref("preferred_quality") || "1080";
    streams.sort(function (a, b) {
        function rank(v) { return (v.label.indexOf(language) >= 0 ? 100000 : 0) + (v.label.indexOf(quality) >= 0 ? 10000 : 0) + (parseInt(v.quality, 10) || 0); }
        return rank(b) - rank(a);
    });
    if (!streams.length) throw new Error("No supported AnimeGG embeds found");
    return streams;
}
