import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { DOMAIN, PUBLIC_ROUTES } = require('../scripts/generate-sitemap.js');
const root = new URL('../frontend/', import.meta.url);
const read = name => fs.readFileSync(new URL(name.replace(/^\//,''),root));
const sitemap = read('sitemap.xml').toString();
assert.deepEqual([...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m=>m[1]), PUBLIC_ROUTES.map(r=>DOMAIN+r.path));
const social = '/assets/brand/jobxapply-social-v20261215.jpg';
assert(sitemap.includes(DOMAIN+social));
const titles = new Set(), descriptions = new Set();
for (const {path: route} of PUBLIC_ROUTES) {
 const html = read(route==='/'?'index.html':route).toString();
 assert(html.includes(`<link rel="canonical" href="${DOMAIN+route}">`),route);
 assert(!/<meta name="robots" content="[^\"]*noindex/i.test(html),route);
 for(const tag of ['<link rel="icon" href="/favicon.ico" sizes="any">','<link rel="icon" type="image/png" sizes="96x96" href="/favicon.png">','<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">']) assert(html.includes(tag),route);
 const title=html.match(/<title>([^<]+)<\/title>/)?.[1];
 const desc=html.match(/<meta name="description" content="([^"]+)"/)?.[1];
 assert(title && !titles.has(title),`Duplicate/missing title: ${route}`); titles.add(title);
 assert(desc && !descriptions.has(desc),`Duplicate/missing description: ${route}`); descriptions.add(desc);
 for(const tag of ['property="og:image"','name="twitter:image"']) assert(html.includes(`${tag} content="${DOMAIN+social}"`),route);
}
for(const [name,size] of [['favicon.png',96],['assets/favicon.png',96],['assets/favicon-16.png',16],['assets/favicon-32.png',32],['apple-touch-icon.png',180],['assets/apple-touch-icon.png',180],['assets/brand/icon-512.png',512]]) {
 const png=read(name); assert.equal(png.readUInt32BE(16),size,name); assert.equal(png.readUInt32BE(20),size,name);
}
assert.deepEqual(read('apple-touch-icon.png'),read('assets/apple-touch-icon.png'));
assert.deepEqual(read('favicon.png'),read('assets/favicon.png'));
assert.deepEqual(read('assets/app-logo.png'),read('assets/brand/icon-512.png'));
const ico=read('favicon.ico'); assert.equal(ico.readUInt16LE(2),1); assert.equal(ico.readUInt16LE(4),4);
assert([16,32,48,96].every(size=>Array.from({length:4},(_,i)=>ico[6+i*16]).includes(size)));
const source=fs.readFileSync(new URL('../netlify/edge-functions/public-alias.js',import.meta.url),'utf8');
const {default:alias,config}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
for(const route of PUBLIC_ROUTES){
 const stem=route.path==='/'?'/index':route.path.replace(/\.html$/,'');
 assert(config.path.includes(stem));
 for(const method of ['GET','HEAD']) {const r=alias(new Request(DOMAIN+stem+'?utm_source=fixture',{method}),{next(){throw Error('Unexpected pass-through')}});assert.equal(r.status,301);assert.equal(r.headers.get('location'),DOMAIN+route.path+'?utm_source=fixture');}
}
assert.equal(alias(new Request(DOMAIN+'/tracker'),{next:()=>42}),42);
assert.equal(alias(new Request(DOMAIN+'/index',{method:'POST'}),{next:()=>42}),42);
const robotGroups=read('robots.txt').toString().split(/\r?\n\r?\n/).filter(x=>x.includes('User-agent:'));
for(const agent of ['Googlebot','Googlebot-Image','Bingbot','OAI-SearchBot','Claude-SearchBot','PerplexityBot','DuckAssistBot','*']) {
 const group=robotGroups.find(x=>x.split(/\r?\n/).includes('User-agent: '+agent));assert(group?.includes('Allow: /'));assert(group?.includes('Disallow: /admin/'));assert(!/Disallow: \/(?:assets|favicon|apple-touch)/.test(group));
}
console.log(`PASS ${PUBLIC_ROUTES.length} canonical routes, unique titles/descriptions, brand assets, social cards, alias redirects and crawler rules`);
