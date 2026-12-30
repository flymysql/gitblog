import { getAdminTopPages } from './cloudflare-pv.js';
const KEY='gitblog-cf-stats-admin-v1';
export function getStoredAdminSecret(){try{return sessionStorage.getItem(KEY)||'';}catch{return '';}}
export function clearAdminSecret(){try{sessionStorage.removeItem(KEY);}catch{}}
export async function verifyAdminSecret(secret){
  if(!secret)throw new Error('请输入统计管理密钥');
  await getAdminTopPages(secret,1);
  try{sessionStorage.setItem(KEY,secret);}catch{}
}
