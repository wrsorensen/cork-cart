const http = require('http');
http.createServer((req, res) => {
  let b = ''; req.on('data', d => b += d); req.on('end', () => {
    let j; try { j = JSON.parse(b); } catch { res.statusCode = 400; return res.end('{}'); }
    const first = j.messages[0].content[0]; const len = (first && first.source) ? first.source.data.length : 0;
    console.log('MOCK img b64 len', len, 'sys:', String(j.system).slice(0, 30));
    res.setHeader('content-type', 'application/json');
    const wrap = (text) => res.end(JSON.stringify({ content: [{ type: 'thinking', thinking: '' }, { type: 'text', text }] }));
    if (String(j.system).includes('REAL recipe online')) {
      const imgs = (j.messages[0].content || []).filter(c => c.type === 'image').length;
      const txt = (j.messages[0].content || []).filter(c => c.type === 'text').map(c => c.text).join(' ');
      console.log('FIND images=' + imgs + ' tool=' + (j.tools && j.tools[0] && j.tools[0].type) + ' messages=' + j.messages.length + ' text=' + txt.replace(/\s+/g, ' ').slice(0, 400));
      if (txt.includes('Already offered')) { return wrap(JSON.stringify({ queries: ['ribeye cheesesteak skillet provolone bell pepper'], candidates: [ { url: 'http://127.0.0.1:8797/good2', title: 'Cheesesteak Peppers Skillet', how_close: 'close', matches: ['ribeye', 'provolone'], differences: ['no mushrooms'] }, { url: 'http://127.0.0.1:8797/good', title: 'Should be excluded', how_close: 'similar', matches: [], differences: [] } ], note: null })); }
      if (j.messages.length === 1) { return res.end(JSON.stringify({ stop_reason: 'pause_turn', content: [{ type: 'server_tool_use', id: 'x', name: 'web_search', input: { query: 'q' } }] })); }
      return wrap(JSON.stringify({ queries: ['philly cheesesteak skillet ribeye provolone peppers', 'cheesesteak skillet one pan'], candidates: [
        { url: 'http://127.0.0.1:8797/good', title: 'Skillet Chicken & Rice', how_close: 'very close', matches: ['one-pan skillet', 'peppers and onions'], differences: ['uses chicken, not ribeye'] },
        { url: 'http://127.0.0.1:8797/ogonly', title: 'Cool Pasta Reel', how_close: 'similar', matches: [], differences: [] },
        { url: 'http://127.0.0.1:8797/blocked', title: 'Blocked Page', how_close: 'close', matches: [], differences: [] } ], note: null }));
    }
    if (String(j.system).includes('label recipes')) {
      const txt = (j.messages[0].content || []).filter(c => c.type === 'text').map(c => c.text).join(' ');
      console.log('TAGS for: ' + txt.split('\n')[0]);
      const tags = /shrimp/i.test(txt) ? ['shrimp','seafood','dinner'] : /steak|ribeye|cheesesteak/i.test(txt) ? ['steak','beef','dinner'] : /pasta|spaghetti|alfredo/i.test(txt) ? ['pasta','italian','dinner'] : ['dinner'];
      return wrap(JSON.stringify({ tags }));
    }
    if (String(j.system).includes('substitutes')) {
      return wrap('{"swaps":[{"name":"Greek Yogurt","note":"Use the same amount."},{"name":"Cashew Cream","note":"Blend soaked cashews with lemon."},{"name":"Cream Cheese","note":"Thin with a little milk."}]}');
    }
    if (String(j.system).includes('ONE recipe')) {
      const n = j.messages[0].content.filter(c => c.type === 'image').length;
      const pasted = j.messages[0].content.filter(c => c.type === 'text').map(c => c.text).join(' ');
      console.log('READ images=' + n + ' pasted=' + (pasted.includes('Pasted text:') ? pasted.split('Pasted text:')[1].replace(/\s+/g, ' ').slice(0, 200) : 'none'));
      if (pasted.includes('NO RECIPE HERE')) return wrap('{"title":null,"description":null,"ingredients":[],"steps":[],"servings":null,"note":"No recipe found in the text."}');
      if (pasted.includes('Pasted text:') && n === 0) return wrap(JSON.stringify({title:'Caption Tacos',description:null,ingredients:['1 lb ground beef','1 packet taco seasoning','8 taco shells'],steps:['Brown the beef.','Fill the shells.'],servings:null,note:null}));
      return wrap(JSON.stringify({title:`Test Chili (${n} pages)`,description:null,ingredients:['2 cups all-purpose flour','1 lb ground beef','3 cloves garlic, minced','Milk','1 (14 oz) can kidney beans'],steps:['Brown the beef.','Add beans and simmer.'],servings:'6',note:n>1?null:'The recipe looks cut off.'}));
    }
    if (String(j.system).includes('shopping list')) {
      if (len >= 8800 && len <= 8900) return wrap('{"name":"Jalapeno Slices","barcode":null,"barcode_closeup":false,"note":null}'); // the borrowed product picture: its front label reads JALAPENO SLICES
      if (len < 6000) return wrap('{"name":null,"barcode":"012345678905","barcode_closeup":true,"note":null}');               // barcode, not in database
      if (len < 10800) return wrap('{"name":null,"barcode":"016000275683","barcode_closeup":true,"note":null}');             // barcode close-up, in database
      if (len > 14000) return wrap('{"name":"Tomato Sauce","barcode":"016000275683","barcode_closeup":false,"note":null}');   // can with a readable barcode in frame
      return wrap('{"name":"Pineapple Juice","barcode":null,"barcode_closeup":false,"note":null}');                           // front of product
    }
    wrap('```json\n{"category":"wine","name":"Malbec Reserva","producer":"Bodega Test","varietal":"Malbec","vintage":2021,"region":"Mendoza","country":"Argentina","style":"red","abv":13.5}\n```');
  });
}).listen(8799);
