require('http').createServer((q,r)=>{q.resume();q.on('end',()=>{r.statusCode=201;r.end()})}).listen(8796);
