const http=require('http'),fs=require('fs');
http.createServer((req,res)=>{
  console.log('OFF',req.method,req.url,req.headers['user-agent']);
  if(req.url.startsWith('/api/v2/product/')){
    const code=req.url.split('/')[4].split('.')[0];
    res.setHeader('content-type','application/json');
    if(code==='0016000275683'||code==='016000275683') return res.end(JSON.stringify({status:1,product:{product_name:'Mt. Olive Fresh Pack Jalapeno Slices 12 fl oz',generic_name:'Pickles',image_front_url:'http://127.0.0.1:8798/img/front.jpg'}}));
    return res.end(JSON.stringify({status:0}));
  }
  if(req.url==='/img/front.jpg'){res.setHeader('content-type','image/jpeg');return res.end(fs.readFileSync(process.argv[2]+'/borrowed.jpg'));}
  res.statusCode=404;res.end();
}).listen(8798);
