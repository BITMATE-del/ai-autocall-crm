/** Fixed CFD sessions anchored at 00:00 Asia/Seoul.
 * The trading price is the verified quote at the actual order time;
 * every order in a session shares its scheduled expiry.
 */
export type RoundDuration=3|5;
const KST_OFFSET_MS=9*60*60*1000;
export function getCfdRound(nowMs:number,duration:RoundDuration){
 if(!Number.isFinite(nowMs)||![3,5].includes(duration))throw Error("INVALID_ROUND_TIME");
 const dayMs=24*60*60*1000,periodMs=duration*60*1000;
 const kstNow=nowMs+KST_OFFSET_MS;
 const dayStart=Math.floor(kstNow/dayMs)*dayMs;
 const elapsed=kstNow-dayStart;
 const index=Math.floor(elapsed/periodMs);
 const startsAt=dayStart+index*periodMs-KST_OFFSET_MS;
 const endsAt=startsAt+periodMs;
 const day=new Date(dayStart).toISOString().slice(0,10);
 return {duration,round:index+1,totalRounds:dayMs/periodMs,day,startsAt,endsAt,remainingMs:Math.max(0,endsAt-nowMs),roundId:day.replace(/-/g,"")+"-"+duration+"M-"+String(index+1).padStart(3,"0")};
}
