/* 다른 웹 사이트가 이 맥의 결 서버를 부르지 못하게 하는 검사(2026-12-01).
   서버는 이 맥 안에서만 듣지만, 브라우저로 연 다른 사이트의 화면은 이 맥의 주소(127.0.0.1)로 요청을 보낼 수 있다.
   기본 비밀번호는 누구나 아는 값이라 비밀번호만으로는 그런 요청을 가려내지 못한다. 그래서 요청이 어디서 왔는지를 본다.
   - 접속한 주소(Host): 비밀번호를 따로 정하지 않았으면 이 맥의 주소(127.0.0.1, localhost)로 온 요청만 받는다.
     다른 이름의 주소를 이 맥으로 돌려 보내는 수법을 거른다. 비밀번호를 정해 집 안 네트워크에 열었으면(아이폰도 함께) 주소는 가리지 않는다.
   - 보낸 화면의 출처(Origin): 있으면 이 서버의 화면과 같아야 한다. 다리, 단축어, 클로드 창구처럼 브라우저가 아닌 곳은 출처를 보내지 않으므로 그대로 받는다.
   - 브라우저가 붙이는 표시(Sec-Fetch-Site): 다른 사이트의 화면에 넣은 그림이나 링크로 온 요청(출처가 붙지 않는다)을 거른다.
   화면과 떨어진 계산이라 시험하고, 다른 파일을 불러오지 않는다. */
export interface From { host: string; proto: string; origin: string; site: string; open: boolean }

const LOCAL = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);
export const hostName = (host: string) => host.trim().toLowerCase().replace(/:\d+$/, '');
export const isLocalHost = (host: string) => LOCAL.has(hostName(host));

// 받지 않을 요청이면 까닭을, 받을 요청이면 빈 글을 돌려준다
export function originBlock(f: From): string {
  const host = f.host.trim().toLowerCase();
  if (!host) return '접속 주소를 알 수 없는 요청은 받지 않습니다.';
  if (!f.open && !isLocalHost(host)) return '이 맥의 주소(127.0.0.1)로 접속한 요청만 받습니다.';
  const origin = f.origin.trim().toLowerCase();
  if (origin && origin !== `${f.proto.replace(/:$/, '')}://${host}`) return '다른 사이트에서 보낸 요청은 받지 않습니다.';
  const site = f.site.trim().toLowerCase();
  if (site && site !== 'same-origin' && site !== 'none') return '다른 사이트에서 보낸 요청은 받지 않습니다.';
  return '';
}
