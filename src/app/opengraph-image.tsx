import {ImageResponse} from "next/og";
import {readFileSync} from "node:fs";
import {join} from "node:path";
export const runtime="nodejs";
export const alt="META5FT 공식 로고";
export const size={width:1200,height:630};
export const contentType="image/png";
export default function OpenGraphImage(){
 // Use the same actual brand asset as the header rather than a placeholder or a stock symbol.
 const svg=readFileSync(join(process.cwd(),"public/assets/brand/meta5ft-logo.svg"),"utf8");
 const logo=svg.match(/data:image\/webp;base64,[^"]+/)?.[0];
 return new ImageResponse(
  <div style={{width:"100%",height:"100%",display:"flex",alignItems:"center",justifyContent:"center",flexDirection:"column",background:"#09142b",color:"#ffffff",fontFamily:"sans-serif"}}>
    <div style={{display:"flex",alignItems:"center",justifyContent:"center",width:840,height:250,borderRadius:32,background:"#ffffff",padding:"38px 70px"}}>
     {logo?<img src={logo} alt="META5FT" width={650} height={208} style={{objectFit:"contain"}}/>:<div style={{color:"#101c3c",fontSize:105,fontWeight:900}}>META5FT</div>}
    </div>
    <div style={{fontSize:59,fontWeight:850,marginTop:42,letterSpacing:2}}>META5FT</div>
    <div style={{fontSize:25,marginTop:12,color:"#bccce3"}}>meta5ft.com</div>
  </div>,{...size}
 );
}
