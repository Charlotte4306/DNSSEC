> Màn hình mới: chọn **Mô phỏng 3D** trên thanh điều hướng hoặc mở `/#/simulation`. Ứng dụng có Overview, Mô phỏng 3D và Terminal. Link `/#simulation-diagram` cũ vẫn mở màn hình 3D. Chuyển màn hình không tạo truy vấn; chạy từ Overview giữ nguyên màn hình kết quả.

# 3D theo truy vấn thật và phần học cơ chế

Mở `http://localhost:18767/#simulation-diagram`. 3D nằm trong màn hình riêng, dùng chung sự kiện và kết quả với Overview.

**Theo truy vấn thật** là chế độ mặc định. Chọn Bình thường / Can thiệp / Khôi phục rồi bấm Truy vấn thật ngay trong 3D, hoặc dùng nút Truy vấn và truy cập trên Overview. Cả hai dùng chung hàm chạy, Job API, khóa điều phối, run_id, worker và evidence. Một lần bấm chỉ tạo một job. Khi chạy từ Overview, màn hình không tự đổi; mở Mô phỏng 3D để theo dõi cùng lần đo.

**Học cơ chế** giữ sáu cảnh từ bản minh họa: bản đồ, ký dữ liệu, chuỗi tin cậy, xác thực, can thiệp, khôi phục. Các nút phát/dừng/tua trong mục này không chạy Docker. Chạy một truy vấn mới sẽ đưa 3D về chế độ theo dữ liệu thật.

## Sự kiện nào làm cảnh chuyển?

| Mốc | Thể hiện trên 3D |
|---|---|
| job.accepted | Hiện run_id và bài thực nghiệm do backend chấp nhận |
| mode.changed | Đổi trạng thái relay theo mode thực tế đã xác nhận |
| dns.started | Một pulse client → resolver tương ứng |
| dns.response | Một pulse resolver → client; hiển thị RCODE, AD và A thật |
| dns.error | Lỗi/timeout DNS; không suy thành lỗi chữ ký |
| validation.observed | Đọc AD/RCODE do resolver trả; không dựng bước mật mã nội bộ |
| http.connecting | Hiện đang thử TCP; chưa vẽ pulse tới website |
| http.connected | Pulse client → IP website đã kết nối; IP không thuộc khối đã biết thì chỉ ghi số liệu |
| http.request_sent | Ghi nhận request đã gửi, không tạo thêm pulse kết nối |
| http.response | Status và site_id thật; không mặc định 200 hoặc web thật |
| http.finished / http.error | Giữ thông tin nội dung đã nhận hoặc lỗi; DNS trước đó vẫn độc lập |
| http.skipped | Nhánh không gửi HTTP, giữ đường chưa kết nối |
| proof.observed | Ghi là đối chiếu bổ sung; chỉ nói cùng revision khi backend xác nhận |
| job.completed / job.failed | Kết thúc theo trạng thái thật; lỗi không tạo kết quả thành công thay thế |

Hai card plain/secure dùng dữ liệu riêng của mỗi nhánh: DNS, AD, A, IP TCP, HTTP, site_id và đối chiếu access log. Kết quả cuối cùng bổ sung evidence vào đúng run_id, không dùng kết quả kỳ vọng của bài học.

Root, TLD, relay và BIND vẫn có mặt trên bản đồ nhưng các đường upstream là cấu trúc tham chiếu, chưa có telemetry từng hop. Không chạy điểm sáng qua chúng chỉ vì client đang chờ DNS. Muốn quan sát gói mỗi hop cần phần capture/observer sau này.

## Thời gian, reload và diễn lại

Backend có thể gửi nhiều mốc trong một lần polling. Mỗi trao đổi có bằng chứng được vẽ khoảng 350 ms để người xem theo kịp; mốc bên cạnh giữ sequence và timestamp thực. Đây là diễn tiến theo thứ tự sự kiện đã nhận, không mô phỏng RTT thật.

- Không chạy animation vô hạn khi chờ. RAF chỉ hoạt động khi có pulse, camera đang chuyển hoặc bài học đang phát.
- Sequence trùng bị bỏ qua; sự kiện muộn từ run cũ không sửa run mới.
- Tải lại trong cùng tab đọc lại job đã lưu, không gửi POST mới; sự kiện lịch sử cập nhật trạng thái ngay, không phát backlog cũ.
- Nút Diễn lại lần đo chỉ phát các sự kiện đã có, không chạy truy vấn DNS/HTTP mới.
- Rời tab 3D, chuyển sang Terminal, ẩn trang hoặc tắt chuyển động sẽ đưa phần sự kiện đã nhận về trạng thái tĩnh; phép đo backend vẫn tiếp tục.
- Reduced motion giữ đủ số liệu, không vẽ pulse.
- Chọn bài mới chưa chạy giữ run trước và đánh dấu dữ liệu cũ. Đổi cấu hình ngoài luồng cũng không biến kết quả cũ thành phép đo mới.
- Yêu cầu 409, mất kết nối hoặc job lỗi hiển thị lỗi; không suy diễn ra IP/HTTP thành công.

## Điều khiển

Kéo xoay góc nhìn, +/−, Góc gốc và Phóng to vẫn dùng được ở cả hai chế độ. Chọn khối bằng chuột hoặc Tab/Enter để đọc vai trò. Xem bằng chứng mở vùng evidence của Overview. Khi ở toàn màn hình, các nút về lab hoặc evidence sẽ thoát fullscreen trước.

Phần Học cơ chế gồm sáu cảnh, mỗi cảnh 12 giây, dừng khi hết cảnh cuối. KSK/ZSK, DS và điều kiện kiểm tra trong phần đó là giải thích khái niệm; không xuất log/run_id/digest giả. RRSIG bảo vệ RRset và thông tin ký cần thiết, không phải chữ ký của một checksum file đơn giản. Chuỗi DS là quan hệ tin cậy, không phải truy vấn root gửi sang TLD.

## Cấu trúc

- `dashboard/static/js/simulation-3d.js`: renderer hình khối/camera, bài học và bộ nhận sự kiện live.
- `dashboard/templates/partials/simulation_3d.html`, `static/css/simulation-3d.css`: chọn nguồn dữ liệu, card hai nhánh, sự kiện, điều khiển và fullscreen.
- `dashboard/static/js/app.js`: phát sự kiện giao diện lúc bắt đầu/lỗi/kết quả cuối/stale; vẫn là nơi duy nhất tạo và theo dõi Job API.
- `dashboard/static/js/chain-diagram.js`: mở tab 3D khi người dùng chạy truy vấn.

Không thêm thư viện/CDN, polling riêng hoặc endpoint Docker mới cho 3D.

## Kiểm thử

API local cổng 18767 và Docker lab phải chạy. Node cần Playwright/Microsoft Edge.

```powershell
node tests/check_live_3d.cjs
node tests/check_simulation_3d.cjs
node tests/check_chain_dashboard.cjs
```

`check_live_3d.cjs` chạy baseline → attack → recovery thật, so run_id, DNS/HTTP/evidence, pulse với sequence gốc; kiểm tra polling đứt/nối, reload không tạo job, replay không POST, reduced motion, mobile và lỗi 409. Các ca sự kiện giả lập được tách riêng sau phần nghiệm thu thật để kiểm tra HTTP lỗi vẫn giữ DNS đúng, NXDOMAIN có AD, timeout, event trùng và run cũ.

`check_simulation_3d.cjs` chọn chế độ Học cơ chế, kiểm tra sáu cảnh và số POST bằng 0. Đây không thay thế nghiệm thu DNS/HTTP thật. `SIM_ARTIFACTS` đổi nơi lưu ảnh; `LAB_URL` đổi server test.


## Nhịp chạy thật

Job từ dashboard truyền `--step-delay 1` cho worker: chờ 1 giây trước DNS và thêm 1 giây trước HTTP nếu nhánh được phép truy cập. Hai nhánh vẫn chạy song song. Mốc `presentation.wait` và trường `presentation_pacing.wait_ms` ghi riêng khoảng chờ; `dns.elapsed_ms` và `http.elapsed_ms` không chứa khoảng chờ này. SERVFAIL/timeout không thêm bước HTTP. CLI mặc định không chờ; `--step-delay 0` chạy nhanh, giới hạn tham số 0–2 giây. Tốc độ pulse hình giữ 350 ms.

## Kiểm tra điều hướng ba màn hình

`node tests/check_simulation_screen.cjs` dùng fixture API trong trình duyệt để kiểm tra route, link cũ, reload, giữ trạng thái, fullscreen, về evidence, mobile và một lần gửi job từ 3D. Không gửi truy vấn tới Docker hay VPS. Truy vấn thật ở các bộ nghiệm thu khác phải chạy trên lab local sẵn sàng.
