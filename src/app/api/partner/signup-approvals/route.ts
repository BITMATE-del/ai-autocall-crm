import {listSignupApprovals,decideSignupApproval} from "@/lib/signup-approval-actions";
export const dynamic="force-dynamic";
export async function GET(req:Request){return listSignupApprovals(req,"partner")}
export async function POST(req:Request){return decideSignupApproval(req,"partner")}
