import {ImageResponse} from "next/og";
export const runtime="nodejs";
export const alt="META5FT 공식 거래 서비스";
export const size={width:1200,height:630};
export const contentType="image/png";
export default function OpenGraphImage(){
 return new ImageResponse(
  <div style={{width:"100%",height:"100%",display:"flex",flexDirection:"column",justifyContent:"space-between",padding:"82px 90px",background:"linear-gradient(135deg,#081127 0%,#122a54 58%,#0c1b36 100%)",color:"#ffffff",fontFamily:"sans-serif"}}>
   <div style={{display:"flex",alignItems:"center",gap:22}}>
    <div style={{width:72,height:72,borderRadius:20,background:"#82edcc",display:"flex",alignItems:"center",justifyContent:"center",color:"#092044",fontSize:36,fontWeight:900}}>M</div>
    <div style={{fontSize:48,fontWeight:850,letterSpacing:1}}>META5FT</div>
   </div>
   <div style={{display:"flex",flexDirection:"column",gap:20}}>
    <div style={{height:5,width:92,background:"#82edcc",borderRadius:3}}/>
    <div style={{fontSize:64,fontWeight:800,letterSpacing:-2}}>주식 · CFD 거래 서비스</div>
    <div style={{fontSize:29,color:"#c4d5ec"}}>시장 정보와 거래 내역을 한 곳에서</div>
   </div>
   <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",fontSize:24,color:"#aabed9"}}>
    <span>META5FT</span><span>meta5ft.com</span>
   </div>
  </div>,{...size}
 );
}
