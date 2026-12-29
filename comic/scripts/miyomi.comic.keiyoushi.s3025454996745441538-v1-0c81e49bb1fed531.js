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

var CONFIG = {"baseUrl":"https://nyanukafe.com","language":"en","options":{"popularSelector":".series-splide .splide__slide:not(.splide__slide--clone)"},"variant":"classic"};
/* SPDX-License-Identifier: Apache-2.0
 * Adapted from pinned Keiyoushi Keyoapp, KeyoappV2, KeyoappLivewire and reviewed subclasses.
 * Modified: synchronous SDK v1; paid chapters hidden by default, remote code is never evaluated.
 */
function koDocument(url) { return requestText(absolute(CONFIG.baseUrl + "/",url),{Referer:CONFIG.baseUrl + "/"}); }
function koIdentity(url) { return absolute(CONFIG.baseUrl + "/",url).replace(/^https:\/\/[^/]+/,""); }
function koNovel(row) { return row.attrs["data-type"] === "novel" || row.attrs["aria-label"] === "novel" || nodes(row.html,'[data-type="novel" i], [aria-label="novel" i], span:matchesOwn((?i)^novel$)').length > 0; }
function koImage(row) {
    var image;
    if (CONFIG.variant === "livewire") image = first(row.html,"img[alt$=' cover']").attrs.src;
    else if (CONFIG.variant === "v2") { var img = first(row.html,"img"); image = img.attrs["data-src"] || img.attrs.src; }
    else {
        var style = first(row.html,"*[style*=background-image], div[class*=photoURL], div[style*=photoURL]").attrs.style || "";
        var match = /url\(['"]?([^'"()]+)['"]?\)/.exec(style);
        image = match ? match[1] : null;
        if (image) image = image.replace(/([?&])w=[^&]*/g,"$1w=480");
    }
    return image ? absolute(CONFIG.baseUrl + "/",image) : undefined;
}
function koMedia(row,latest) {
    var link = row.attrs.href ? row : first(row.html, latest ? "h2.ru-title > a" : "a[href]");
    if (!link.attrs.href) throw new Error("Keyoapp comic URL absent");
    var image = latest ? first(row.html,"img.ru-cover-img").attrs["data-src"] : null;
    return {url:koIdentity(link.attrs.href),title:CONFIG.variant === "v2" ? (latest ? link.text : first(row.html,"h2").text) : link.attrs.title || link.text,
        coverUrl:image ? absolute(CONFIG.baseUrl + "/",image) : koImage(row)};
}
function koCatalog(query,page,kind) {
    if (CONFIG.variant === "v2") {
        if (kind === "latest") {
            var latest = koDocument("/?_ajax=recent-chapters&page="+page);
            return {items:nodes(latest.body,"article.ru-card").filter(function(r) { return !koNovel(r); }).map(function(r) { return koMedia(r,true); }),hasNextPage:nodes(latest.body,"button[aria-label^=Next]:not([disabled])").length > 0};
        }
        var path = "/?_ajax=search&offset=" + (page-1)*20;
        if (kind === "popular") path += "&sort=popular";
        if (query.trim()) path += "&q=" + encodeURIComponent(query);
        var data = JSON.parse(koDocument(path).body);
        if (typeof data.html !== "string" || typeof data.has_more !== "boolean") throw new Error("Keyoapp search response absent");
        return {items:nodes(data.html,"a.group[href]").filter(function(r) { return !koNovel(r); }).map(function(r) { return koMedia(r,false); }),hasNextPage:data.has_more};
    }
    var url, selector;
    if (CONFIG.variant === "livewire") {
        if (kind === "latest") { url = "/latest?page="+page; selector = "div.grid > div.group"; }
        else { url = "/search?page="+page+(kind === "popular" ? "&sort=popular" : "&title="+encodeURIComponent(query.slice(0,100))); selector = "main#main-content [wire:key*='serie']"; }
    } else {
        if (page > 1) return {items:[],hasNextPage:false};
        url = kind === "popular" ? "/" : kind === "latest" ? "/latest/" : "/series?q="+encodeURIComponent(query);
        selector = kind === "popular" ? (CONFIG.options.popularSelector || "div:contains(Popular) + div .group.overflow-hidden.grid, div:contains(Popularie) + div .group.overflow-hidden.grid, div:contains(Trending) + div .group.overflow-hidden.grid") : kind === "latest" ? "div.grid > div.group" : "#searched_series_page > button";
    }
    var doc = koDocument(url), entries = nodes(doc.body,selector);
    if (CONFIG.variant !== "livewire" && kind === "search") entries = entries.filter(function(r) { return (r.attrs.title || first(r.html,"a[title]").attrs.title || "").toLowerCase().indexOf(query.toLowerCase()) >= 0; });
    return {items:entries.filter(function(r) { return !koNovel(r); }).map(function(r) { return koMedia(r,false); }),hasNextPage:CONFIG.variant === "livewire" && (kind === "latest" ? nodes(doc.body,"a[href*='?page=']").length > 0 : entries.length >= 20)};
}
function getPopular(page) { return koCatalog("",page,"popular"); }
function getLatest(page) { return koCatalog("",page,"latest"); }
function search(query,page) { return koCatalog(query,page,"search"); }
function koSlug(doc,url) { return first(doc.body,"[data-series-uid][data-series-slug]").attrs["data-series-slug"] || url.replace(/\/$/,"").split("/").pop(); }
function getDetails(url) {
    var doc = koDocument(url), v2 = CONFIG.variant === "v2", live = CONFIG.variant === "livewire";
    var status = first(doc.body,v2 ? ":matchesOwn((?i)^(ongoing|completed|dropped|paused|hiatus)(\\s+series)?$)" : live ? "a[aria-label=Status]" : "div:has(span:containsOwn(Status)) ~ div").text.toLowerCase();
    var authorSel = live ? "dt:contains(Author) + dd" : "div:has(span:containsOwn(Author)) ~ div";
    var artistSel = live ? "dt:contains(Artist) + dd" : "div:has(span:containsOwn(Artist)) ~ div";
    var cover = v2 ? first(doc.body,"meta[property=og:image]").attrs.content : koImage({html:doc.body});
    var genre = v2 ? 'a[href*="?browse&tag"]' : live ? "div:has(>h1) a[href*='/genres/']" : "div:has(>h1) a[href*='genre=']";
    return {url:url,title:first(doc.body,v2 ? "h1" : "div.grid > h1").text,coverUrl:cover ? absolute(doc.url,cover) : undefined,
        author:v2 ? first(doc.body,".l3-person:has(.l3-role:containsOwn(Author)) .truncate, span.text-xs:containsOwn(Author)").text || first(doc.body,"p.l2-by").text.replace(/^By /,"").split(",")[0] : first(doc.body,authorSel).text,
        artist:v2 ? first(doc.body,".l3-person:has(.l3-role:containsOwn(Artist)) .truncate").text : first(doc.body,artistSel).text,
        summary:first(doc.body,v2 ? "#series-desc" : "#expand_content p").text,status:status.indexOf("ongoing") === 0 ? "ongoing" : status.indexOf("completed") === 0 ? "completed" : "unknown",
        genres:nodes(doc.body,genre).map(function(n) { return n.text; })};
}
function getChapters(url) {
    var doc = koDocument(url), html = doc.body, selector, paid = miyomi.getPref("showPaidChapters") === true;
    if (CONFIG.variant === "v2") {
        var data = JSON.parse(koDocument("/?_chapters_html=1&series_slug="+encodeURIComponent(koSlug(doc,url))).body);
        html = data.rows_html;
        if (typeof html !== "string") throw new Error("Keyoapp chapter response absent");
        selector = "a.chapter-row[href]";
    } else selector = "#chapters > a, #chapters > div";
    return nodes(html,selector).filter(function(row) {
        var locked = row.attrs["data-ch-locked"] === "1" || nodes(row.html,"img[alt~=Coin], img[src*=star-circle]").length > 0;
        return (!locked || paid) && !nodes(row.html,".text-sm span:matches(Upcoming)").length;
    }).map(function(row) {
        var link = row.attrs.href ? row : first(row.html,"a[href]");
        if (!link.attrs.href) throw new Error("Keyoapp chapter URL absent");
        return {url:koIdentity(link.attrs.href), name:row.attrs["data-ch-label"] || first(row.html,".text-sm").text || link.text};
    });
}
function getPages(url) {
    var doc = koDocument(url), pages;
    if (CONFIG.variant === "v2") pages = nodes(doc.body,"#strip-reader img.reader-page").map(function(n) { return n.attrs.src; });
    else if (CONFIG.variant === "livewire") {
        var value = first(doc.body,"[x-data^=immersiveReader]").attrs["x-data"] || "", match = /JSON\.parse\('([\s\S]*?)'\)/.exec(value);
        if (!match) throw new Error("Keyoapp chapter requires its authorized logged-in session or purchase");
        pages = JSON.parse(JSON.parse('"' + match[1] + '"')).map(function(p) { return p.path; });
    } else {
        var ids = nodes(doc.body,"#pages > img[uid]").map(function(n) { return n.attrs.uid; }).filter(function(s) { return !!s; });
        var host = /realUrl\s*=\s*`[^`]+\/\/([^/]+)/.exec(doc.body);
        if (ids.length) {
            if (!host) throw new Error("Keyoapp reader CDN absent");
            var cdn = "https://" + host[1].replace(/\$\{[^}]*\}/g,"") + "/uploads/";
            pages = ids.map(function(id) { return cdn+id; });
        } else pages = nodes(doc.body,"#pages > img").map(function(n) { return n.attrs["data-lazy-src"] || n.attrs["data-src"] || n.attrs.src; }).filter(function(s) { return /^(https?:)?\/\/cdn\d*\.keyoapp\.com/.test(s || ""); });
    }
    if (!pages.length) throw new Error("Keyoapp reader images absent or unavailable");
    return pages.map(function(p) { return {url:absolute(doc.url,p),headers:{Referer:doc.url}}; });
}
