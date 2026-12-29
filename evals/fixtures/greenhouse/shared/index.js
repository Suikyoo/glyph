export const TOPIC = 'greenhouse/readings'; export const parse = (b) => { const r = JSON.parse(b); return { temp: Number(r.temp), at: Date.now() }; };
