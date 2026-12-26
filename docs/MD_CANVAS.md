# 읽기 전용 마크다운 캔버스

[Tourmaline Chrome의 e5c9260](https://github.com/m00nlygreat/tourmaline-chrome/tree/e5c92609e92298b3ab0368f44581ce2c20bef13c)을 기준으로 분석했다. The Viewer의 마크다운 캔버스는 **문서를 읽고 탐색하는 용도로만** 사용한다. 모든 조작은 화면 상태에만 영향을 주며 원문과 문서 순서를 유지한다.

Tourmaline은 **제목으로 나눈 원문 구간을 HTML 카드로 표시하고, 카드의 위치와 크기는 원문과 별도로 저장한다.** 사용자가 보는 캔버스는 스크롤과 확대가 가능한 작업 공간이다. HTML `<canvas>`는 배경 점 격자만 그린다. 본문은 HTML이므로 브라우저의 줄바꿈과 텍스트 선택 기능을 활용할 수 있다.

## 한 문서가 여러 화면으로 나뉘는 과정

다음 원문에서 첫 줄을 1행으로 센다.

```md
회의 기록
# 기획
초안입니다.
## 일정
금요일까지 검토
## 담당
기획팀
# 배포
월요일 공개
```

| 현재 화면 | 왼쪽 보조 카드 | 가로로 배치되는 섹션 카드 |
| --- | --- | --- |
| 문서 전체 | 도입부 ‘회의 기록’(1행) | 기획(2~7행), 배포(8~9행) |
| 기획 안으로 진입 | 제목 ‘기획’(2행), 도입부 ‘초안입니다.’(3행) | 일정(4~5행), 담당(6~7행) |
| 일정 안으로 진입 | 제목 ‘일정’(4행), 본문 ‘금요일까지 검토’(5행) | 없음 |

전체 화면의 ‘기획’ 카드에는 ‘일정’과 ‘담당’의 내용까지 들어 있다. Ctrl 또는 Cmd를 누른 채 ‘기획’ 카드를 클릭하면 같은 원문을 더 잘게 나눠 보여 준다. 탐색 경로에서 상위 범위를 선택하면 다시 큰 단위로 읽을 수 있다.

### 분할 규칙

1. [parseMarkdown과 collectMarkdownHeadings](https://github.com/m00nlygreat/tourmaline-chrome/blob/e5c92609e92298b3ab0368f44581ce2c20bef13c/src/app/app.js#L1006-L1094)는 문서 앞의 프런트매터를 분리하고 본문을 markdown-it으로 파싱한다. `heading_open` 토큰의 시작 행에 프런트매터 행 수를 더해 원문 위치를 얻는다. 코드 펜스 안의 `#`은 제목 토큰이 되지 않는다.
2. `buildScope`는 현재 범위에서 제목 단계의 최솟값을 찾는다. 그 단계의 제목부터 다음 같은 단계 제목 직전까지가 한 카드다. H1이 없고 H2와 H4만 있으면 H2가 첫 화면의 기준이 된다.
3. 각 섹션에서 첫 제목 행을 뺀 범위에 같은 규칙을 재귀 적용한다. 부모 카드의 `childScopeId`가 하위 화면을 가리킨다. 프런트매터는 루트에서만 별도 카드로 표시한다. 첫 제목 앞의 글과 제목 없는 본문은 비어 있지 않으면 보조 카드(`orphan`)로 둔다.
4. [enterScope](https://github.com/m00nlygreat/tourmaline-chrome/blob/e5c92609e92298b3ab0368f44581ce2c20bef13c/src/app/app.js#L2257-L2282)가 현재 범위와 탐색 경로를 갱신한다. 화면에 그릴 카드 목록과 레이어 트리는 같은 범위에서 가져온다.

## 화면 구성과 좌표 계산

[화면 구조](https://github.com/m00nlygreat/tourmaline-chrome/blob/e5c92609e92298b3ab0368f44581ce2c20bef13c/src/app/index.html#L60-L67)와 [스타일](https://github.com/m00nlygreat/tourmaline-chrome/blob/e5c92609e92298b3ab0368f44581ce2c20bef13c/src/app/app.css#L238-L272)을 간추리면 다음과 같다.

```text
canvas-area
├─ grid-layer <canvas>       화면에 보이는 점 격자
└─ stage-scroll              스크롤 영역
   └─ stage-size             배율을 반영한 스크롤 크기
      └─ stage               CSS scale 적용
         └─ article × N      절대 위치로 배치한 현재 범위의 카드
```

[renderCanvas](https://github.com/m00nlygreat/tourmaline-chrome/blob/e5c92609e92298b3ab0368f44581ce2c20bef13c/src/app/app.js#L1716-L1770)는 이전 화면의 리소스를 정리한 뒤 현재 범위의 카드를 다시 만든다. 프런트매터에는 전용 표시기를 사용한다. 일반 카드는 [임베드 치환 → markdown-it HTML 변환 → 제목 단계 보정](https://github.com/m00nlygreat/tourmaline-chrome/blob/e5c92609e92298b3ab0368f44581ce2c20bef13c/src/app/app.js#L1829-L1833)을 거쳐 본문을 표시한다.

| 동작 | 계산과 화면 갱신 |
| --- | --- |
| [초기 배치](https://github.com/m00nlygreat/tourmaline-chrome/blob/e5c92609e92298b3ab0368f44581ce2c20bef13c/src/app/app.js#L1300-L1325) | 저장된 위치가 없는 섹션은 폭 380px, 가로 간격 460px로 배치한다. 보조 카드는 왼쪽에 세로로 쌓는다. |
| [카드 표시](https://github.com/m00nlygreat/tourmaline-chrome/blob/e5c92609e92298b3ab0368f44581ce2c20bef13c/src/app/app.js#L2685-L2691) | 14,000 × 9,000px 작업 영역의 중심을 원점으로 삼는다. CSS 위치는 `left = 7000 + x`, `top = 4500 + y`다. 높이는 내용에 맞춘다. |
| [이동과 폭 조절](https://github.com/m00nlygreat/tourmaline-chrome/blob/e5c92609e92298b3ab0368f44581ce2c20bef13c/src/app/app.js#L2283-L2334) | 포인터 이동량을 배율로 나눠 시작 좌표나 폭에 더한다. 50%에서 화면상 60px 이동하면 저장 좌표는 120만큼 변한다. 오른쪽 손잡이로 폭을 240~1,200px 안에서 조절한다. |
| [화면 이동과 확대](https://github.com/m00nlygreat/tourmaline-chrome/blob/e5c92609e92298b3ab0368f44581ce2c20bef13c/src/app/app.js#L2335-L2376) | 휠로 스크롤하고 Ctrl 또는 Cmd와 휠로 확대한다. [setZoom](https://github.com/m00nlygreat/tourmaline-chrome/blob/e5c92609e92298b3ab0368f44581ce2c20bef13c/src/app/app.js#L2580-L2591)은 배율 변경 전 포인터 아래의 작업 영역 좌표를 구하고 변경 후 같은 화면 위치에 오도록 스크롤을 보정한다. |
| [격자 갱신](https://github.com/m00nlygreat/tourmaline-chrome/blob/e5c92609e92298b3ab0368f44581ce2c20bef13c/src/app/app.js#L2755-L2821) | 화면 크기와 기기 픽셀 비율에 맞춰 배경 버퍼를 잡는다. 스크롤과 배율을 반영해 보이는 점만 애니메이션 프레임에 맞춰 다시 그린다. |

## 화면 상태 저장

[saveLayout과 loadLayout](https://github.com/m00nlygreat/tourmaline-chrome/blob/e5c92609e92298b3ab0368f44581ce2c20bef13c/src/app/app.js#L2823-L2859)은 IndexedDB의 `layouts`에 문서 키별로 카드 좌표·크기, 배율, 스크롤 위치와 화면 오프셋을 저장하고 복원한다. 마크다운 파일만 복사하면 배치는 따라가지 않는다.

## The Viewer 구현

마크다운 문서에서 **보기 → 캔버스 → 원본** 순으로 탭이 표시된다. [캔버스](../src/features/markdown/MarkdownCanvas.tsx)는 카드와 화면 모두 음수 좌표를 허용한다. CSS 변환으로 카드의 화면 위치를 `문서 좌표 × 배율 − 화면 오프셋`으로 계산하고 점 격자에도 같은 오프셋을 적용한다.

| 동작 | 조작 |
| --- | --- |
| 화면 이동 | 빈 공간 드래그, 휠, 트랙패드 스크롤, 한 손가락으로 밀기 |
| 확대·축소 | Ctrl/Cmd+휠은 커서 위치, 터치 핀치는 두 손가락의 중심을 기준으로 한다. 도구 모음 버튼은 캔버스에서 마지막으로 가리킨 지점이나 화면 중앙을 사용한다. |
| 카드 복사 | 카드 오른쪽 위의 복사 아이콘으로 제목과 하위 섹션을 포함한 카드의 마크다운을 복사한다. |
| 하위 화면 진입 | Ctrl/Cmd를 누르면 진입 가능한 카드 위에서 손 모양 포인터가 나타난다. 이때 카드 본문이나 제목을 클릭하거나 오른쪽 꺾쇠를 누른다. 링크와 복사 버튼은 원래 동작을 유지한다. |
| 상위 화면 복귀 | Backspace로 한 단계 올라가거나 탐색 경로에서 원하는 단계를 선택한다. |
| 카드 찾기 | 목록에서 카드를 선택하거나 ‘화면에 맞추기’로 음수 좌표까지 포함한 카드 영역을 가운데로 모아 본다. ‘배치 초기화’는 카드를 처음 순서대로 다시 놓는다. |

[제스처 처리](../src/features/markdown/useCanvasGestures.ts)는 트랙패드의 Ctrl+휠 이벤트와 Safari의 제스처 이벤트, 터치 입력을 구분한다. 핀치 도중 두 손가락의 중심이 이동하면 처음 중심 아래에 있던 문서 지점도 새 중심을 따라간다.

1. **문서 구조를 분석한다.** [마크다운 파서](../src/domain/markdown.ts)에서 최상위 블록의 제목과 참조 링크 정의를 수집한다. [카드 분할](../src/features/markdown/canvas.ts)은 두 줄짜리 Setext 제목까지 한 단위로 처리하고 인용문·목록 안의 제목을 본문에 남긴다. 보조 카드도 섹션 카드와 함께 가로로 배치한다.
2. **현재 화면의 카드만 표시한다.** [MarkdownPreview](../src/features/markdown/MarkdownPreview.tsx)의 HTML 정제와 로컬 참조 처리 방식을 재사용한다. 다른 섹션에 정의된 링크도 문서 전체의 참조 정보를 사용해 해석한다. 체크리스트는 체크 상태만 표시한다.
3. **읽기와 탐색 동작을 구분한다.** 본문 드래그는 텍스트 선택에, 카드 손잡이 드래그는 배치 이동에 사용한다. 링크를 누르면 해당 대상으로 이동한다. 하위 화면은 별도 버튼으로 열고, 상위 화면으로 돌아오면 이전 배율과 스크롤 위치를 복원한다.
4. **화면 상태만 별도로 관리한다.** 문서 ID·리비전·탐색 범위별로 최근 64개 화면의 카드 위치·폭과 배율·화면 오프셋을 메모리에 둔다. 캔버스에는 원문을 변경하거나 파일에 쓰는 콜백을 전달하지 않는다.
5. **처음 여는 화면은 카드 전체를 중앙에 맞춘다.** 저장된 배치가 없거나 배치를 초기화하면 카드 전체의 경계가 가로·세로 중앙에 오도록 맞춘다. 가장자리에 최소 20px을 남기고 최대 100%로 표시한다. 글꼴과 이미지 로드로 크기가 바뀌면 다시 계산한다. 사용자가 직접 이동하거나 배율·폭을 조절하면 자동 맞춤을 멈춘다.

### 검증 기준

- 예시의 ‘기획’에서 ‘일정’으로 들어갔다가 돌아오면 ‘기획’의 카드 배치와 읽던 위치가 유지된다.
- 본문을 선택해 복사할 때 카드가 이동하지 않는다. 링크를 누르면 하위 화면 진입이 함께 실행되지 않는다.
- 카드 이동, 폭 조절, 확대·축소, 체크 항목 클릭 후에도 원문, 문서 변경 표시, 실행 취소 기록이 그대로다.
- 서로 다른 폴더에 있는 동명 파일의 화면 상태가 섞이지 않는다.
