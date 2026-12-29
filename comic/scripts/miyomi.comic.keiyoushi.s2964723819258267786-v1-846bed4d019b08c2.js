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

var CONFIG = {"baseUrl":"https://mangadistrict.com","language":"en","variant":"mangadistrict"};
/* SPDX-License-Identifier: Apache-2.0
 * Adapted from pinned Keiyoushi MadaraBase/Madara/MadaraNoAjax and the
 * KissmangaIn, MangaDistrict, Manhwatop and Toonily subclasses.
 * Modified: synchronous SDK v1, request-local post-ID/path resolution and
 * explicit parent-title context in getPages; protected readers unsupported.
 */
function mdHeaders(referer) {
    var headers={Referer:referer || CONFIG.baseUrl+"/"};
    if (CONFIG.variant==="mangadistrict") headers.Cookie="mtp_view=classic";
    if (CONFIG.variant==="toonily") headers.Cookie="toonily-mature="+(miyomi.getPref("pref_show_mature")===true ? "1" : "0");
    return headers;
}
function mdDocument(url) { return requestText(absolute(CONFIG.baseUrl+"/",url),mdHeaders()); }
function mdPost(url,fields,referer) {
    var headers=mdHeaders(referer); headers["Content-Type"]="application/x-www-form-urlencoded"; headers["X-Requested-With"]="XMLHttpRequest";
    var body=Object.keys(fields).map(function(key) { return encodeURIComponent(key)+"="+encodeURIComponent(fields[key]); }).join("&");
    var target=absolute(CONFIG.baseUrl+"/",url), response=miyomi.request(target,"POST",headers,body);
    if (!response.ok) throw new Error(response.error || "HTTP "+response.status);
    return {body:response.body,url:response.finalUrl || target};
}
function mdPath(url) { return url.replace(/^https:\/\/[^/]+/,"").replace(/[?#].*$/,""); }
function mdPostId(html) {
    var id=first(html,"[id^=manga-chapters-holder]").attrs["data-id"] || first(html,"input.rating-post-id").attrs.value || first(html,"a[data-post]").attrs["data-post"] || first(html,"#manga-reading-nav-head[data-id]").attrs["data-id"];
    if (!id) { var match=/[?&]p=(\d+)/.exec(first(html,"link[rel=shortlink]").attrs.href || ""); id=match && match[1]; }
    return id && /^\d+$/.test(id) ? id : null;
}
function mdImage(row,base) {
    var attrs=row.attrs, value=attrs["data-wpfc-original-src"] && CONFIG.variant==="mangadistrict" ? attrs["data-wpfc-original-src"] : attrs["data-src"] || attrs["data-lazy-src"] || attrs["data-lzl-src"] || attrs["data-cfsrc"] || attrs["data-manga-src"];
    if (!value && attrs.srcset) {
        var candidates=attrs.srcset.split(",").map(function(item) { return item.trim().split(/\s+/); });
        candidates.sort(function(a,b) { return parseFloat(b[1] || "0")-parseFloat(a[1] || "0"); });
        value=candidates[0][0];
    }
    value=value || attrs.src;
    return value ? absolute(base,value.trim()) : undefined;
}
function mdTitleDocument(url) {
    if (!url) throw new Error("Madara parent-title context required");
    var target=/^\d+$/.test(url) ? "/?post_type=wp-manga&p="+url : url;
    var doc=mdDocument(target), path=mdPath(doc.url);
    if (path==="/" || !first(doc.body,"div.post-title h3, div.post-title h1, #manga-title > h1").text) throw new Error("Madara title redirect/details unresolved; refresh title");
    return doc;
}
function mdArchive(html,base,searchCards) {
    var rows=nodes(html,searchCards ? ".c-tabs-item__content" : "div.page-item-detail, .manga__item, .c-tabs-item__content");
    return rows.map(function(row) {
        var link=first(row.html,".post-title a");
        if (!link.attrs.href) return null;
        var id=row.attrs["data-post-id"] || first(row.html,"[data-post-id]").attrs["data-post-id"];
        if (!id && searchCards) id=mdPostId(mdDocument(link.attrs.href).body);
        if (!id || !/^\d+$/.test(id)) return null;
        return {url:id,title:link.text,coverUrl:mdImage(first(row.html,"img"),base)};
    }).filter(function(item) { return item!==null; });
}
function mdAjaxCatalog(page,order,query,alt) {
    var fields={action:"madara_load_more",page:String(page-1),template:"madara-core/content/content-archive","vars[paged]":"1","vars[template]":"archive","vars[posts_per_page]":"25","vars[post_type]":"wp-manga","vars[post_status]":"publish","vars[manga_archives_item_layout]":"big_thumbnail"};
    if (CONFIG.variant!=="manhwatop") { fields["vars[meta_query][0][key]"]="_wp_manga_chapter_type"; fields["vars[meta_query][0][value]"]="manga"; }
    if (order) { fields["vars[orderby]"]="meta_value_num"; fields["vars[meta_key]"]=order; fields["vars[order]"]="DESC"; }
    if (query && alt) { fields["vars[meta_query][alternative][key]"]="_wp_manga_alternative"; fields["vars[meta_query][alternative][value]"]=query; fields["vars[meta_query][alternative][compare]"]="LIKE"; }
    else if (query) fields["vars[s]"]=query;
    var doc=mdPost("/wp-admin/admin-ajax.php",fields), items=mdArchive(doc.body,doc.url,false);
    return {items:items,hasNextPage:items.length===25};
}
function mdHtmlCatalog(page,order,query) {
    var directory=CONFIG.variant==="toonily" ? "serie" : "series", path="/"+directory+"/";
    if (query && CONFIG.variant==="toonily") path="/search/"+query.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"")+"/";
    else if (query) path="/";
    if (page>1) path+="page/"+page+"/";
    if (order) path+="?m_orderby="+order;
    if (query && CONFIG.variant!=="toonily") path+="?s="+encodeURIComponent(query)+"&post_type=wp-manga";
    var doc=mdDocument(path), items=mdArchive(doc.body,doc.url,false);
    if (!items.length && query) items=mdArchive(doc.body,doc.url,true);
    return {items:items,hasNextPage:nodes(doc.body,CONFIG.variant==="mangadistrict" ? ".wp-pagenavi .current + a" : "div.nav-previous, a.nextpostslink, #navigation-ajax").length>0};
}
function mdHtmlMode() { return CONFIG.variant==="mangadistrict" || CONFIG.variant==="toonily"; }
function getPopular(page) { return mdHtmlMode() ? mdHtmlCatalog(page,"views","") : mdAjaxCatalog(page,"_wp_manga_views",""); }
function getLatest(page) { return mdHtmlMode() ? mdHtmlCatalog(page,"latest","") : mdAjaxCatalog(page,"_latest_update",""); }
function search(query,page) {
    if (mdHtmlMode()) return mdHtmlCatalog(page,"",query);
    var result=mdAjaxCatalog(page,"",query);
    if (query.trim()) {
        var alt=mdAjaxCatalog(page,"",query,true), seen={};
        result.items.forEach(function(item) { seen[item.url]=true; });
        alt.items.forEach(function(item) { if (!seen[item.url]) { seen[item.url]=true; result.items.push(item); } });
        result.hasNextPage=result.hasNextPage || alt.hasNextPage;
    }
    return result;
}
function getDetails(url) {
    var doc=mdTitleDocument(url), statuses=nodes(doc.body,"div.summary-content, div.summary-heading:contains(Status) + div"), status=statuses.length ? statuses[statuses.length-1].text.toLowerCase() : "";
    return {url:url,title:first(doc.body,"div.post-title h3, div.post-title h1, #manga-title > h1").text,
        author:nodes(doc.body,"div.author-content > a, div.manga-authors > a").map(function(row) { return row.text; }).filter(function(s) { return !/^(updating|atualizando)$/i.test(s); }).join(", "),
        artist:nodes(doc.body,"div.artist-content > a").map(function(row) { return row.text; }).join(", "),
        summary:first(doc.body,CONFIG.variant==="toonily" ? "div.content-area div.summary__content" : "div.description-summary div.summary__content, div.summary_content div.post-content_item > h5 + div, div.summary_content div.manga-excerpt").text,
        coverUrl:mdImage(first(doc.body,"div.summary_image img"),doc.url),genres:nodes(doc.body,"div.genres-content a, div.tags-content a").map(function(row) { return row.text; }),
        status:/^(completed|complete)$/.test(status) ? "completed" : /^(ongoing|on going|updating)$/.test(status) ? "ongoing" : "unknown"};
}
function getChapters(url) {
    var doc=mdTitleDocument(url), path=mdPath(doc.url), html=doc.body;
    if (CONFIG.variant!=="mangadistrict") html=mdPost(path.replace(/\/$/,"")+"/ajax/chapters/",{},doc.url).body;
    return nodes(html,"li.wp-manga-chapter").map(function(row) {
        var link=first(row.html,"a"), href=(link.attrs.href || "").trim();
        if (!href || /^#|^javascript:/i.test(href)) return null;
        var slug=mdPath(absolute(doc.url,href)).replace(/\/$/,"").split("/").pop();
        return slug ? {url:slug,name:link.text} : null;
    }).filter(function(item) { return item!==null; });
}
function getPages(url,mangaUrl) {
    if (!url || url.indexOf("/")>=0) throw new Error("Madara chapter slug required; refresh chapter list");
    var title=mdTitleDocument(mangaUrl), chapterUrl=CONFIG.baseUrl+mdPath(title.url).replace(/\/$/,"")+"/"+url+"/", doc=mdDocument(chapterUrl);
    if (nodes(doc.body,"#chapter-protector-data").length) throw new Error("Protected Madara reader unsupported");
    if (nodes(doc.body,"#single-pager").length) doc=mdDocument(chapterUrl+"?style=list");
    if (nodes(doc.body,"#chapter-protector-data").length) throw new Error("Protected Madara reader unsupported");
    if (nodes(doc.body,".content-blocked.login-required").length) throw new Error("Madara chapter requires an authorized login");
    var selector=CONFIG.variant==="mangadistrict" ? "div.page-break img:not(noscript img):not(#image-99999)" : "div.page-break, li.blocks-gallery-item, .reading-content .text-left:not(:has(.blocks-gallery-item))";
    var pages=nodes(doc.body,selector).map(function(row) {
        var image=CONFIG.variant==="mangadistrict" ? row : first(row.html,"img"), value=mdImage(image,doc.url);
        return value ? {url:value,headers:mdHeaders(doc.url)} : null;
    }).filter(function(item) { return item!==null; });
    if (!pages.length) throw new Error("Madara reader images absent; source/session review required");
    return pages;
}
