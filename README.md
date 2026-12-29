구축된 공용 모듈(@qoolla/script-parser 및 각 프로젝트의 유틸리티)의 사용법과 프로젝트별 적용 가이드입니다.

1. 프로젝트별 Import 경로
모든 프로젝트는 기존 유틸리티 경로 또는 **공용 패키지(@qoolla/script-parser)**를 통해 동일한 함수와 타입을 즉시 사용할 수 있습니다.

프로젝트	권장 Import 경로
student-ai-support	import { ... } from "@/services/utils";
qoolla/tutor-web	import { ... } from "@/services/utils";
go3math-class-nextjs-trpc-web	import { ... } from "@/services/utils";
viewer	import { ... } from "@/services/utils";
qoolla-student-app (RN)	import { ... } from "@/utils/script-maker";
qoolla-student2-app (RN)	import { ... } from "@/utils/script-maker";
패키지 직접 참조 시	import { ... } from "@qoolla/script-parser";
2. 주요 기능별 사용 예제
① 스크립트 URL 다운로드 및 파싱 (fetchAndParseReleaseScript / scriptMaker)
releaseScriptUrl로부터 JSON을 안전하게 받아 캔버스 재생 규격에 맞게 파싱합니다.

typescript
import { fetchAndParseReleaseScript } from "@/services/utils";
// 1. releaseScriptUrl 파싱
const scriptData = await fetchAndParseReleaseScript(currentScript.releaseScriptUrl);
// 2. 파싱된 데이터 적용
setStudySequences(scriptData.contents);
setPrepMembers(scriptData.prepMembers);
setSyncMembers(scriptData.syncMembers);
setBackgroundCut(scriptData.backgroundCut);
setCurtains(scriptData.curtains);
①-1 스크립트가 준비되지 않은 유닛 대체 (createFallbackRawScript / createFallbackGuideScript, v1.4.0)
releaseScriptUrl 이 없거나 요청이 실패해도 실황수업이 끊기지 않도록, 유닛 이미지를 actionType=BACKGROUND 로 깐 컷 1개와 빈 메타 블록(PREPS/SYNCS/GROUPS 등은 [], ACT_SUBS/ANIMATIONS 등은 {})으로 된 스크립트를 만듭니다. 메타 값으로 null 은 쓰지 않습니다(캔버스에서 .filter 호출 시 에러).

typescript
import { createFallbackRawScript, createFallbackGuideScript, scriptMaker } from "@qoolla/script-parser";
// tutor-web: 기본 release 스크립트로 업로드할 raw 배열
const rawCuts = createFallbackRawScript({ image: currentScript.unitImage });
// app: 메모리에서 바로 쓸 GuideScript
const cuts = createFallbackGuideScript({ image: currentScript.unitImage });
// 또는 기존 다운로드 함수에 fallback 지정 — URL 누락/요청 실패/빈 스크립트면 기본 스크립트 반환
const script = await scriptMaker(currentScript.releaseScriptUrl, undefined, { fallbackImage: currentScript.unitImage });
// fetchAndParseReleaseScript(url, fetchFn, { fallbackImage }) 도 동일
parseDocument 는 이제 PREPS/SYNCS/GROUPS 가 null 로 저장돼 있어도 [] 로, ACT_SUBS/ANIMATIONS/FADEOUTS/APPENDIX 는 {} 로 정규화합니다.
② 실시간 라이브 메시지 수신 및 자동 분기 처리 (handleLiveClassMessage)
TopicLiveClassView나 hotlineClassViewerView의 GraphQL Subscription onData에서 수신된 메시지를 데스크탑/모바일 환경에 맞춰 한 줄로 디스패치합니다.

typescript
import { useSubscription } from "@apollo/client/react";
import { handleLiveClassMessage, isMobileDevice } from "@/services/utils";
useSubscription(ONLINE_TOPIC_CLASS_MESSAGE_ADDED, {
  variables: { topicId },
  onData: async ({ data }) => {
    await handleLiveClassMessage(
      data, // 수신된 raw message
      {
        // 1. 상태 및 컨텍스트
        currentScript,
        scriptList,
        canvas: scriptDrivenClassCanvasRef.current,
        // 2. UI 제어 콜백
        closeBoardMemo: () => closeBoardMemo(),
        closeModalHandler: () => closeModalHandler(),
        setCutSequence: (step) => setCutSequence(step),
        setLastGuide: (guide) => setLastGuide(guide),
        setCurrentScript: (script) => setCurrentScript(script),
        setCurrentUnit: (unit) => setCurrentUnit(unit),
        setPopupUrl: (url) => setPopupUrl(url),
        setShowPopupModal: (show) => setShowPopupModal(show),
        addToast: (msg, type) => addToast(msg, type),
        downloadScript: () => downloadScript(),
        // 3. 지점 재생 콜백 (동보기 지연 포함)
        playToPoint: async (guide) => {
          await playToPoint(studySequences, guide, lastGuide, {
            runCut: async (cut) => runCut(cut),
            runPrologue: async (cut, leaderId) => runPrologue(cut),
            runEpilogue: async (cut, leaderId) => runEpilogue(cut),
            hasPrologue: (leaderId) => hasPrologue(leaderId),
            hasEpilogue: (leaderId) => hasEpilogue(leaderId),
          });
        },
      },
      {
        // 데스크탑 / 모바일 지정 (생략 시 User-Agent 자동 감지)
        platform: isMobileDevice() ? "mobile" : "desktop",
      }
    );
  },
  onError: (err) => console.error("Subscription Error:", err),
});
③ 스크립트 재생 및 이전 지점 복원 (playToPoint / fastforward)
이전 재생 지점부터 지정된 지점까지 이어 재생하거나, 가장 최근의 CLEAN / BACKGROUND부터 고속 재생합니다 (돋보기 효과 진입점 await sleep(600) 자동 적용).

typescript
import { playToPoint, fastforward } from "@/services/utils";
// 1. 이전 진행 지점(lastGuide)부터 목표 지점(targetGuide)까지 순차 재생
await playToPoint(
  studySequences, // 컷 목록
  targetGuide,    // 목표 위치 { studyIdx, step, ... }
  lastGuide,      // 마지막 진행 위치
  {
    runCut: async (cut, info) => await runCut(cut),
    runPrologue: async (cut, leaderId, info) => await runPrologue(cut),
    runEpilogue: async (cut, leaderId, info) => await runEpilogue(cut),
    hasPrologue: (leaderId, cut) => hasPrologue(leaderId),
    hasEpilogue: (leaderId, cut) => hasEpilogue(leaderId),
    runMagnifier: async ({ idx, steps }) => {
      // 돋보기 재생 시 600ms 지연 자동 처리
    },
    onStateChange: (state) => {
      setCurrentIdx(state.currentIdx);
      setCutSequence(state.cutSequence);
    }
  }
);
// 2. 특정 시점부터의 고속 되감기/재생 (fastforward)
await fastforward(studySequences, targetGuide, callbacks);
// findNearestCleanBefore 가 CLEAN / CLEAN_SCENE / CLEAR / BACKGROUND 중 가장 가까운 컷부터 재생합니다.
// fastforward 는 각 컷·step(prologue/main/epilogue) 실행 뒤 CATCH_UP_GAP_MS(180ms) 간격을 둡니다.
④ 스텝 단위 진행 및 특정 위치 실행 (runNext / runAt)
강사 화면 또는 학생 뷰어에서 prologue → main → epilogue 상태 머신에 따라 다음 스텝을 진행합니다.

typescript
import { runNext, runAt } from "@/services/utils";
// 다음 단계 진행 (prologue -> main -> epilogue -> next cut)
const nextState = await runNext(
  studySequences,
  currentIdx,
  cutSequence,
  callbacks
);
// 특정 인덱스 및 특정 단계 직접 실행
const targetState = await runAt(
  studySequences,
  targetCutIdx,
  "main", // 'prologue' | 'main' | 'epilogue'
  callbacks
);

⑤ Go3 Math 수학 과목 및 챕터 목록 API (MATH_SUBJECTS, getMathSubjects, getMathChapters 등)
Go3 Math Service (Qoolla)에서 제공하는 과목, 챕터, 수능 계열 정보를 표준화하여 제공합니다.

typescript
import {
  MATH_SUBJECTS,
  MATH_AGENDA,
  MATH_CHAPTERS,
  MATH_MAJORS,
  getMathSubjects,
  getMathSubjectById,
  getMathSubjectByValue,
  getMathSubject,
  getMathSubjectLabel,
  getMathChapters,
  getMathChapterById,
  getMathMajors,
} from "@qoolla/script-parser";

// 1. 전체 과목 목록 조회
const subjects = getMathSubjects();
// [ { id: 11, value: "BASIC_MATH", label: "기초 수학", chapters: [...] }, ... ]

// 2. ID 또는 Value로 과목 조회
const math1 = getMathSubjectById(2);
const calculus = getMathSubjectByValue("CALCULUS");
const subject = getMathSubject("HIGHSCHOOL_MATH_BASE_A");

// 3. 과목 한글명(라벨) 가져오기
const label = getMathSubjectLabel("HIGHSCHOOL_MATH2"); // "수학 2"

// 4. 과목별 챕터 목록 조회 (파라미터 생략 시 전체 챕터 목록 반환)
const chapters = getMathChapters("STATISTICS"); // 확률과 통계 챕터 목록

// 5. 챕터 ID로 조회
const chapter = getMathChapterById(21); // { id: 21, title: "순열과 조합(II)", ... }

// 6. 수능 계열/선택과목 목록 조회
const majors = getMathMajors(); // [ { value: "A", label: "문과" }, ... ]

⑥ Markdown + LaTeX → MathJaxWrapper HTML 변환기 (v1.7.0, 무의존성)
런타임 의존성 없이 React Native, Next.js 브라우저, Node.js 서버 어디서나 동일한 결과로 Markdown + LaTeX 문자열(또는 기존 HTML)을 MathJaxWrapper 호환 HTML로 변환합니다.
- 수식 내부 `<`, `>` → `\lt `, `\gt ` 및 `\left<`, `\right>` → `\left\langle `, `\right\rangle `, `\lcm{...}` 매크로 안전 치환
- `\[...\]`, `\(...\)` 구분자 정규화 (코드 블록·인라인 코드 보호)
- 비인라인(블록) 이미지 표준 너비 적용 (`body`: `960px`, `solution`: `420px`, 문장 중간 인라인 이미지는 강제 너비 미적용)
- 기존 HTML(`<div>`, `<p>`, `<img>` 등)이 입력되면 태그를 보존한 채 수식과 잔여 Markdown 이미지만 정규화

```typescript
import {
  BLOCK_IMAGE_WIDTH_PX,
  applyNonInlineImageWidths,
  encodeMarkdownImageUrls,
  markdownInlineToMathJaxHtml,
  markdownToMathJaxHtml,
  normalizeLatexDelimitersForMarkdown,
  preprocessMarkdownForMathJax,
  replaceRawMarkdownImagesInHtml,
  sanitizeTexForMathJax,
  type ImageWidthRole,
  type MathJaxHtmlOptions,
} from "@qoolla/script-parser";

// 1. 문제 본문 (비인라인 이미지 width:960px, 단일 줄바꿈 <br /> 유지)
const problemHtml = markdownToMathJaxHtml(
  "**문제.** $0 < a < b$일 때 \\(x^2 < a^2\\)을 푸시오.\n![](https://example.com/fig(1).png)",
  { imageRole: "body" }
);

// 2. 풀이 (비인라인 이미지 width:420px)
const solutionHtml = markdownToMathJaxHtml(
  "인수분해하면\n$(x-a)(x+a) < 0$이다.\n![](https://example.com/sol.png)",
  { imageRole: "solution", preserveLineBreaks: true }
);

// 3. 단답/제목 인라인 변환 (바깥 <div> 제거)
const answerHtml = markdownInlineToMathJaxHtml("$a < x < b$", { imageRole: "solution" });

// 4. 저수준 유틸리티 단독 사용
const safeTex = sanitizeTexForMathJax("a < b"); // "a \\lt  b"
const normalizedMd = normalizeLatexDelimitersForMarkdown("\\(a<b\\)"); // "$a<b$"
const preMd = preprocessMarkdownForMathJax(normalizedMd);
const encodedMd = encodeMarkdownImageUrls("![](https://example.com/a(1).png)");
const fixedHtml = replaceRawMarkdownImagesInHtml("<div>![fig](https://example.com/f.png)</div>", "body");
const sizedHtml = applyNonInlineImageWidths(fixedHtml, "solution");
```
3. 패키지 의존성 추가 방법 (GitHub 직접 참조)

로컬 상대경로(`file:../...`) 대신 GitHub 리포지토리를 직접 참조합니다.
패키지 이름(key)이 동일하므로 **기존 import 문은 변경할 필요가 없습니다.**

각 프로젝트의 `package.json`:

```json
{
  "dependencies": {
    "@qoolla/script-parser": "github:arasu007-naver/qoolla-package#v1.0.0"
  }
}
```

설치:

```bash
npm install
```

주의사항

- **반드시 태그(`#v1.0.0`)로 고정하세요.** `#main`으로 두면 소비 프로젝트가 언제
  업데이트될지 예측할 수 없고, 갱신하려면 `npm update @qoolla/script-parser`를
  별도로 실행해야 합니다.
- `dist/`가 리포지토리에 커밋되어 있으므로 설치 시 별도 빌드가 필요 없습니다.
  따라서 `package.json`에 `prepare` 스크립트를 추가하면 안 됩니다
  (`build.js`는 외부 경로의 `tsc`에 의존하므로 소비자 환경에서 실패합니다).
- 리포지토리가 public이라 SSH 키 없이도 설치됩니다. `package-lock.json`에
  `git+ssh://`로 기록되지만 npm이 HTTPS 타르볼로 폴백하므로 CI에서도 동작합니다.
- 버전 갱신 절차: `src` 수정 → `npm run build` → `dist` 포함 커밋 →
  `package.json`의 `version` 올림 → 새 태그 푸시 → 소비 프로젝트의 `#vX.Y.Z` 수정.
