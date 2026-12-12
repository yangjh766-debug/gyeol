// 여행일지(journal.ts)와 영상 파일 검사(video.ts의 videoProblem)의 시험. 이름과 내용은 모두 지어낸 것이다.
import { describe, expect, it } from 'vitest';
import { addPrompt, dayAt, dayTitle, DAYS_MAX, draftJob, isVideoId, journalOf, nightsText, pickDay, pickDays, PROMPTS, promptsFor, rowsOf, shotsOf, spread, timeAt, tripDays, tripTz, TZ_CHOICES, VIDEO_MAX, withShots } from './journal';
import { dayQuery, rowsToPhotos } from './photos';
import type { Rec } from './model';

const rec = (id: string, kind: string, title: string, props: Record<string, any> = {}, more: Partial<Rec> = {}): Rec => ({ id, kind, title, body: '', props, photos: [], createdAt: 1, updatedAt: 1, owner: 'me', ...more } as Rec);
const KST = 540, at = (day: string, hm: string, tz = KST) => Date.parse(`${day}T${hm}:00Z`) - tz * 60000;
const trip = rec('t1', 'trip', '지어낸 섬 여행', { place: '지어낸 섬', date: '2026-12-14', end: '2026-12-17', people: ['김가나'] });

describe('여행일지: 날짜와 시각', () => {
  it('여행의 날짜들', () => {
    expect(tripDays(trip)).toEqual(['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17']);
    expect(tripDays(rec('a', 'trip', '', { date: '2026-12-14' }))).toEqual(['2026-12-14']); expect(tripDays(rec('a', 'trip', '', { date: '2026-12-14', end: '2026-12-01' }))).toEqual(['2026-12-14']);
    expect(tripDays(rec('a', 'trip', '', {}))).toEqual([]); expect(tripDays(rec('a', 'trip', '', { date: '틀린 날짜' }))).toEqual([]);
    expect(tripDays(rec('a', 'trip', '', { date: '2026-01-01', end: '2026-12-31' })).length).toBe(DAYS_MAX);
    expect(nightsText(1)).toBe('당일'); expect(nightsText(4)).toBe('3박 4일');
  });
  it('여행지의 시각으로 날짜를 가른다', () => {
    // 한국 시각 12월 15일 01:30은 두 시간 느린 곳에서는 12월 14일 23:30이다
    const t = at('2026-12-15', '01:30'); expect(dayAt(t, KST)).toBe('2026-12-15'); expect(dayAt(t, 420)).toBe('2026-12-14'); expect(timeAt(t, 420)).toBe('23:30');
    expect(tripTz(trip, KST)).toBe(KST); expect(tripTz({ ...trip, props: { ...trip.props, tz: 420 } }, KST)).toBe(420); expect(tripTz({ ...trip, props: { ...trip.props, tz: '420' } }, KST)).toBe(KST); expect(tripTz({ ...trip, props: { ...trip.props, tz: 9999 } }, KST)).toBe(KST);
    expect(TZ_CHOICES[0][0]).toBe(540); expect(new Set(TZ_CHOICES.map(x => x[0])).size).toBe(TZ_CHOICES.length); expect(TZ_CHOICES.find(x => x[0] === 420)?.[1]).toContain('태국');
  });
});

describe('여행일지: 날짜별로 엮기', () => {
  const d1 = rec('d1', 'diary', '첫날', { date: '2026-12-14', shots: { 'pa-A': { at: at('2026-12-14', '15:00') }, 'pa-B': { at: at('2026-12-14', '09:00') } } }, { body: '바다를 봤다', photos: ['pa-A', 'pa-B', 'manual-1', 'v-clip1'] });
  const d1b = rec('d1b', 'diary', '같은 날 둘째 일기', { date: '2026-12-14' }, { createdAt: 5, body: '둘째' });
  const d3 = rec('d3', 'diary', '셋째 날', { date: '2026-12-16' }, { body: '   ' });
  const gone = rec('dx', 'diary', '지운 일기', { date: '2026-12-15' }, { deleted: true, body: '지움' } as any);
  const other = rec('dz', 'diary', '여행 밖', { date: '2026-12-20' }, { body: '밖' });
  const e1 = rec('e1', 'event', '배 타기', { date: '2026-12-14', slot: '13:00~14:00', place: '선착장' }), e2 = rec('e2', 'event', '아침 산책', { date: '2026-12-14', slot: '07:00~08:00', place: '해변' }), e3 = rec('e3', 'event', '시간 없는 일정', { date: '2026-12-14', place: '해변' });
  const m1 = rec('m1', 'money', '점심', { date: '2026-12-14', amount: 20000 }), m2 = rec('m2', 'money', '기념품', { date: '2026-12-16', amount: 15000 });
  const t = { ...trip, photos: ['pa-C', 'pa-D', 'pa-E'], props: { ...trip.props, shots: { 'pa-C': { at: at('2026-12-15', '10:00') }, 'pa-D': { at: at('2026-12-30', '10:00') }, 'pa-E': { at: at('2026-12-14', '08:00'), v: 1 } } } } as Rec;
  const j = journalOf(t, [d1, d1b, d3, gone, other, e1, e2, e3, m1, m2, t], [m1, m2], KST);
  it('날마다 그날의 일기, 사진, 일정, 지출을 모은다', () => {
    expect(j.days.map(d => d.day)).toEqual(['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17']); expect(j.days.map(d => d.n)).toEqual([1, 2, 3, 4]);
    expect(j.days[0].diary?.id).toBe('d1'); expect(j.days[1].diary).toBeNull(); expect(j.days[2].diary?.id).toBe('d3');
    expect(j.days[0].events.map(e => e.id)).toEqual(['e2', 'e1', 'e3']); expect(j.days[0].places).toEqual(['해변', '선착장']);
    expect(j.days[0].spendSum).toBe(20000); expect(j.days[2].spend.map(r => r.id)).toEqual(['m2']); expect(j.days[1].spendSum).toBe(0);
  });
  it('사진은 찍은 시간순으로, 찍은 때를 모르는 것은 뒤에 놓고, 여행 기록의 사진은 찍은 날에 놓는다', () => {
    expect(j.days[0].shots.map(s => s.id)).toEqual(['pa-E', 'pa-B', 'pa-A', 'manual-1', 'v-clip1']);
    expect(j.days[0].shots.find(s => s.id === 'v-clip1')).toMatchObject({ video: true, rec: 'd1' }); expect(j.days[0].shots.find(s => s.id === 'pa-E')).toMatchObject({ video: false, frame: true, rec: 't1' });
    expect(j.days[1].shots.map(s => s.id)).toEqual(['pa-C']); expect(j.loose.map(s => s.id)).toEqual(['pa-D']);
  });
  it('표지와 요약 숫자', () => {
    expect(j.cover).toBe('pa-C'); expect(j.stats).toEqual({ days: 4, nights: 3, photos: 6, videos: 1, spend: 35000, written: 1, places: 2 });
    const bare = journalOf(trip, [d1], [], KST); expect(bare.cover).toBe('pa-B'); expect(journalOf(rec('n', 'trip', '날짜 없음', {}), [d1], [], KST)).toMatchObject({ days: [], cover: null });
  });
  it('여행지의 시각을 바꾸면 자정 무렵의 사진이 다른 날로 간다', () => {
    const late = { ...trip, photos: ['pa-L'], props: { ...trip.props, shots: { 'pa-L': { at: at('2026-12-15', '01:30') } } } } as Rec;
    expect(journalOf(late, [], [], KST).days[1].shots.length).toBe(1); expect(journalOf(late, [], [], 420).days[0].shots.length).toBe(1);
  });
  it('찍은 때는 지금 붙어 있는 사진의 것만 남긴다', () => {
    expect(withShots(d1, ['pa-A', 'pa-N'], { 'pa-N': { at: 1234.6, v: 1 } })).toEqual({ 'pa-A': { at: at('2026-12-14', '15:00') }, 'pa-N': { at: 1235, v: 1 } });
    expect(withShots(null, ['x'], {})).toEqual({}); expect(shotsOf(rec('a', 'diary', '', { shots: ['배열'] }))).toEqual({}); expect(shotsOf(null)).toEqual({});
  });
});

describe('여행일지: 대표 사진 고르기와 나눠 넣기', () => {
  const day = '2026-12-14', p = (id: string, hm: string, fav = false) => ({ id, at: at(day, hm), fav });
  it('이어 찍은 비슷한 사진은 하나만, 즐겨찾기를 먼저 고른다', () => {
    const burst = [{ id: 'a', at: 0 }, { id: 'b', at: 5000 }, { id: 'c', at: 9000 }, { id: 'd', at: 90000, fav: true }, { id: 'e', at: 95000 }];
    expect(pickDay(burst, 10).map(x => x.id)).toEqual(['b', 'd']);
    const many = Array.from({ length: 40 }, (_, i) => ({ id: 'p' + i, at: i * 600000, fav: i === 7 || i === 33 })), got = pickDay(many, 10);
    expect(got.length).toBe(10); expect(got.map(x => x.id)).toContain('p7'); expect(got.map(x => x.id)).toContain('p33'); expect(got.map(x => x.at)).toEqual([...got.map(x => x.at)].sort((a, b) => a - b));
    expect(got[0].at).toBeLessThan(40 * 600000 / 5); expect(got[got.length - 1].at).toBeGreaterThan(40 * 600000 * 0.75); expect(pickDay([], 10)).toEqual([]);
  });
  it('날마다 따로 고르고, 고른 것을 찍은 날짜로 나눈다', () => {
    const list = [p('a', '09:00'), p('b', '21:00'), { id: 'c', at: at('2026-12-15', '10:00') }, { id: 'early', at: at('2026-12-13', '23:00') }, { id: 'late', at: at('2026-12-18', '02:00') }];
    expect(pickDays(list, KST, 1).length).toBe(4);
    const by = spread(list, tripDays(trip), KST); expect([...by.keys()]).toEqual(['2026-12-14', '2026-12-15', '2026-12-17']);
    expect(by.get('2026-12-14')!.map(x => x.id)).toEqual(['early', 'a', 'b']); expect(by.get('2026-12-17')!.map(x => x.id)).toEqual(['late']); expect(spread(list, [], KST).size).toBe(0);
    expect(dayTitle(trip, 2)).toBe('지어낸 섬 2일차'); expect(dayTitle(rec('x', 'trip', '', {}), 1)).toBe('여행 1일차');
  });
  it('사진 배치: 한 장 크게, 나머지는 줄 채우기', () => {
    expect(rowsOf(0)).toEqual([]); expect(rowsOf(1)).toEqual([1]); expect(rowsOf(2)).toEqual([2]); expect(rowsOf(3)).toEqual([3]); expect(rowsOf(4)).toEqual([2, 2]); expect(rowsOf(5)).toEqual([1, 2, 2]);
    expect(rowsOf(6)).toEqual([1, 3, 2]); expect(rowsOf(7)).toEqual([1, 3, 3]); expect(rowsOf(8)).toEqual([1, 3, 2, 2]); expect(rowsOf(9)).toEqual([1, 3, 3, 2]); expect(rowsOf(11)).toEqual([1, 3, 3, 2, 2]);
    for (let n = 1; n <= 40; n++) { const r = rowsOf(n); expect(r.reduce((a, b) => a + b, 0)).toBe(n); expect(Math.max(...r)).toBeLessThanOrEqual(4); }
  });
  it('보관함의 화면을 찍은 그림은 표시를 달아 자동 선택에서 뺄 수 있게 한다', () => {
    expect(dayQuery({ a: 0, b: 10 })).toContain('ZKINDSUBTYPE AS s');
    const { list } = rowsToPhotos([{ u: '5A3B0C1D-11E1-4F02-8A1B-C0FFEE0001A1', t: 100, k: 0, s: 10 }, { u: '5A3B0C2D-11E2-4F02-8A2B-C0FFEE0002A1', t: 200, k: 0, s: 2 }]);
    expect(list[0].shot).toBe(true); expect(list[1].shot).toBeUndefined();
  });
});

describe('여행일지: 글감과 초안, 영상 파일', () => {
  it('첫날, 가운데 날, 마지막 날의 글감이 다르고 하루에 세 개를 넘지 않는다', () => {
    expect(promptsFor(1, 5)).toEqual(PROMPTS.first); expect(promptsFor(5, 5)).toEqual(PROMPTS.last); expect(promptsFor(1, 1).length).toBeLessThanOrEqual(3);
    for (let n = 2; n <= 12; n++) { const q = promptsFor(n, 14); expect(q.length).toBeGreaterThanOrEqual(2); expect(q.length).toBeLessThanOrEqual(3); expect(new Set(q).size).toBe(q.length); expect(q[0]).toBe(PROMPTS.mid[0]); }
    expect(promptsFor(2, 14)).not.toEqual(promptsFor(3, 14));
  });
  it('글감은 본문 끝에 작은 제목으로 들어가고 두 번 들어가지 않는다', () => {
    expect(addPrompt('', '오늘 가장 기억에 남는 순간')).toBe('### 오늘 가장 기억에 남는 순간\n'); expect(addPrompt('아침에 걸었다\n\n', '돌아오는 길')).toBe('아침에 걸었다\n\n### 돌아오는 길\n');
    const once = addPrompt('글', '돌아오는 길'); expect(addPrompt(once, '돌아오는 길')).toBe(once.replace(/\s+$/, ''));
  });
  it('초안 지시문은 그날의 사실만 주고 사진의 내용은 짐작하지 않게 한다', () => {
    const d = journalOf({ ...trip, photos: ['pa-C'], props: { ...trip.props, shots: { 'pa-C': { at: at('2026-12-14', '10:00') } } } } as Rec, [rec('e1', 'event', '배 타기', { date: '2026-12-14', slot: '13:00~14:00', place: '선착장' })], [rec('m1', 'money', '점심', { date: '2026-12-14', amount: 20000 })], KST).days[0];
    const job = draftJob(trip, d, KST); for (const x of ['지어낸 섬 여행', '1일차(2026-12-14)', '13:00~14:00 배 타기(선착장)', '점심 20,000원', '사진 1장', '10:00부터 10:00까지', '짐작해 쓰지 않는다', '지어내지 않고', '지우지 말고']) expect(job).toContain(x);
    expect(draftJob(trip, journalOf(trip, [], [], KST).days[1], KST)).not.toContain('그날의 사진');
  });
  it('영상 id와 크기 한도', () => { expect(isVideoId('v-abc')).toBe(true); expect(isVideoId('pa-abc')).toBe(false); expect(isVideoId(null)).toBe(false); expect(VIDEO_MAX).toBe(300 * 1024 * 1024); });
});
