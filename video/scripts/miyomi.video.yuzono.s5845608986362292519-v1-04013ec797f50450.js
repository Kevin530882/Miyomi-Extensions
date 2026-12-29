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

var CONFIG = {"baseUrl":"https://myreadingmanga.info","language":"zh-tw","options":{"siteLanguage":"traditional-chinese"},"variant":null};
/* SPDX-License-Identifier: Apache-2.0
 * Adapted from pinned Yuzono MyReadingManga.kt. Modified: synchronous SDK v1 and direct-source streams.
 */
function mrvHeaders() {
    return {"User-Agent":"Mozilla/5.0 (Linux; Android 13; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.7258.159 Mobile Safari/537.36",Referer:CONFIG.baseUrl+"/"};
}
function mrvDocument(url) { return requestText(absolute(CONFIG.baseUrl+"/",url),mrvHeaders()); }
function mrvIdentity(url) { return absolute(CONFIG.baseUrl+"/",url).replace(/^https:\/\/[^/]+/,""); }
function mrvTitle(title) {
    var value = title.indexOf(": ") >= 0 ? title.slice(title.indexOf(": ")+2) : title;
    value = value.replace(/\s*\[[^]]*]\s*|\s*\(\d{4}\)\s*/g," ").trim();
    if (/\)$/.test(value) && value.lastIndexOf("(") >= 0) value = value.slice(0,value.lastIndexOf("(")).trim();
    return value.replace(/\s+/g," ").trim();
}
function mrvMedia(row,popular) {
    var link = first(row.html,popular ? ".wpp-post-title" : "a.entry-title-link");
    if (!link.attrs.href) throw new Error("MyReadingManga video identity absent");
    var image = first(row.html,popular ? ".wpp-thumbnail" : "a.entry-image-link img");
    var cover = image.attrs["data-src"] || image.attrs["data-cfsrc"] || image.attrs.src || image.attrs["data-lazy-src"];
    if (cover) cover = absolute(CONFIG.baseUrl+"/",cover).replace(/-\d+x\d+(?=\.[^.]+$)/,"");
    return {url:mrvIdentity(link.attrs.href),title:mrvTitle(link.text),coverUrl:cover || undefined};
}
function getPopular(page) {
    if (page > 1) return {items:[],hasNextPage:false};
    var doc = mrvDocument("/popular/popular-videos");
    return {items:nodes(doc.body,".PopularVideos .wpp-list li").map(function(r) { return mrvMedia(r,true); }),hasNextPage:false};
}
function mrvSearch(query,page,latest) {
    var path = latest ? "/?ep_filter_lang="+encodeURIComponent(CONFIG.options.siteLanguage)+"&ep_filter_category=video&s="+(page>1?"&paged="+page:"") : "/page/"+page+"/?ep_filter_category=video&s="+encodeURIComponent(query)+"&ep_filter_lang="+encodeURIComponent(CONFIG.options.siteLanguage);
    var doc = mrvDocument(path);
    return {items:nodes(doc.body,"article.category-video").map(function(r) { return mrvMedia(r,false); }),hasNextPage:nodes(doc.body,"li.pagination-next").length > 0};
}
function getLatest(page) { return mrvSearch("",page,true); }
function search(query,page) { return mrvSearch(query,page,false); }
function getDetails(url) {
    var doc = mrvDocument(url), status = first(doc.body,"a[href*=status]").text.toLowerCase(), author = first(doc.body,".entry-terms a[href*=artist]").text;
    return {url:url,title:mrvTitle(first(doc.body,"h1").text),coverUrl:first(doc.body,"meta[property=og:image]").attrs.content,
        author:author,artist:author,summary:[first(doc.body,"h1").text].concat(nodes(doc.body,".entry-content p:not(p:containsOwn(|)):not(.chapter-class + p)").map(function(p) { return p.text; })).join("\n"),
        genres:nodes(doc.body,".entry-header p a[href*=genre], [href*=tag], span.entry-categories a").map(function(t) { return t.text; }),
        status:status === "completed" || status === "ongoing" || status === "licensed" ? status : "unknown"};
}
function getEpisodes(url) {
    var doc = mrvDocument(url), pager = nodes(doc.body,"a[class=page-numbers]"), last = pager.length ? parseInt(pager[pager.length-1].text,10) : 1, output = [];
    if (!(last > 0)) last = 1;
    if (last > 10000) throw new Error("Unexpected MyReadingManga video page count");
    for (var i=last;i>=1;i--) output.push({url:mrvIdentity(doc.url+"/"+i),name:"Ep. "+i,number:i});
    return output;
}
function getStreams(url) {
    var doc = mrvDocument(url), source = first(doc.body,"div.video-container-ads video source").attrs.src;
    if (!source) throw new Error("MyReadingManga direct video is unavailable or requires its authorized session");
    var headers = mrvHeaders(), cookie = miyomi.getPref("streamCookie");
    if (cookie) headers.Cookie = cookie;
    return [{url:absolute(doc.url,source),label:"Default",headers:headers}];
}
