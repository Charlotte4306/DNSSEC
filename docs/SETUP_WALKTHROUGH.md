> Màn hình mới: chọn **Mô phỏng 3D** trên thanh điều hướng hoặc mở `/#/simulation`. Ứng dụng có Overview, Mô phỏng 3D và Terminal. Link `/#simulation-diagram` cũ vẫn mở màn hình 3D. Chuyển màn hình không tạo truy vấn; chạy từ Overview giữ nguyên màn hình kết quả.

# Xem quá trình thiết lập DNSSEC

## Vị trí và cách dùng

Ứng dụng có ba màn hình. Mở **Mô phỏng 3D → Thiết lập DNSSEC**. Chọn từng bước; dùng **Phóng to** khi trình chiếu. Không cần dựng lại lab hay tạo lại khóa để xem.

1. **Dựng các zone:** root riêng `.`, `test.`, `demo.test.`, SOA serial, NS và glue đọc từ các file zone đã ký.
2. **Chuẩn bị khóa:** DNSKEY công khai của cả ba zone, flags 257/256, algorithm 13 và key tag. Có nhật ký khớp artifact thì ghi rõ khóa được tạo hay dùng lại; không có thì chỉ xác nhận khóa đang tồn tại.
3. **Ký & công bố:** RRSIG, RRset được bảo vệ, key tag, thời hạn, NSEC và kết quả chạy `dnssec-verify` độc lập trên từng file.
4. **Nối DS ở cha:** DS trong root đối chiếu DNSKEY của test.; DS trong test. đối chiếu DNSKEY của demo.test. Tính lại digest bằng dnspython, không suy diễn từ màu sơ đồ.
5. **Cấu hình resolver:** root hints, root trust anchor, cấu hình chung và file cấu hình đọc từ container plain/secure đang chạy.
6. **Truy vấn thật:** chuyển về chế độ theo worker. Nút chuyển chế độ không tạo job; chỉ nút truy vấn mới chạy DNS → HTTP.

Các nút lệnh chỉ mở Terminal và điền lệnh. Người dùng nhấn Enter mới thực hiện. Các lệnh tạo khóa/ký không được thực thi qua Terminal web.

## Nguồn dữ liệu và giới hạn

`GET /api/setup` giữ cùng khóa điều phối với các phép đo, trả 409 khi lab bận. Nó đọc snapshot relay trước/sau, chạy inspector cố định trong authority và đọc hai cấu hình resolver cố định. Không chạy bootstrap, flush cache, đổi attack, truy vấn DNS hoặc HTTP. Không polling Docker cho phần này; bấm **Đọc lại** khi muốn cập nhật.

Inspector chỉ có volume `/signed:ro` và `/trust:ro`; authority không mount volume chứa private key. Chỉ đọc các artifact công khai có tên cố định, không nhận đường dẫn từ trình duyệt. Không đưa private key lên API.

Đây là **snapshot file và kiểm tra độc lập**, không phải packet capture hay telemetry mật mã của Unbound. File ký đúng chưa chứng minh daemon vừa nạp phiên bản đó. Dùng lệnh `dig` trong Terminal và phép đo mới để đối chiếu phản hồi đang phục vụ. Việc snapshot relay không đổi cũng không chứng minh không có ai sửa file bằng công cụ ngoài bộ điều phối.

Chế độ thiết lập không phát gói sáng giả. Đường DS biểu diễn quan hệ tin cậy, không phải root gửi truy vấn sang TLD. Truy vấn thật tiếp tục chỉ diễn hoạt những đoạn có sự kiện worker tương ứng.

## Nhật ký khởi tạo / ký lại

Từ phiên bản này, `init_dnssec.py` ghi `/trust/setup-journal.json` sau khi hoàn thành thành công. Gồm setup_id, timestamps UTC, sequence, key.ready với action created/reused, argv và exit code của công cụ, output giới hạn, SHA-256 của ba file signed, anchor và root hints. Chỉ lưu lần thành công gần nhất; không phải nhật ký bất biến hay chứng cứ chống kẻ kiểm soát host.

Các lần khởi tạo trước khi có tính năng không có lịch sử thực thi. UI không dựng lịch sử giả. Nhật ký chỉ được đánh dấu khớp khi danh sách đủ đúng năm artifact và checksum hiện tại khớp. Nhật ký hỏng, thiếu hoặc không khớp không được dùng để tuyên bố khóa vừa tạo/dùng lại cho artifact hiện tại. Nếu lần refresh sau thất bại, nhật ký thành công trước vẫn tồn tại; checksum giúp phát hiện artifact đã khác.

Bootstrap thực hiện theo phụ thuộc thực tế: chuẩn bị khóa → tính DS → ký demo.test. → ký test. có DS con → ký root có DS test. → xuất trust anchor/config. Sáu bước UI là mạch giảng giải, không phát lại đồng hồ lịch sử. Mở mục nhật ký để xem thứ tự lệnh thực thi đã ghi.

Ký lại tại máy quản trị (không tạo khóa mới khi đủ cặp hiện hữu):

```powershell
docker compose run --rm --no-deps init python3 /app/init_dnssec.py --refresh-only
docker compose restart root tld authority secure plain
```

Dùng đúng biến môi trường/project của lab đang chạy. `--refresh-only` giữ trạng thái relay. Đây là thao tác quản trị thật, không phải nút minh họa. Có tác vụ đang chạy thì chờ hoàn tất trước khi làm. Giữ lại volume khóa, không chạy `down -v` để xem lại các bước.

Lab dùng `dnssec-signzone` thủ công với thời hạn khoảng 30 ngày; không tự gia hạn hay tự rollover bằng `dnssec-policy`. Phủ nhận tồn tại dùng NSEC. Chuỗi này là `. → test. → demo.test.` riêng, không phải chuỗi Internet của domain dùng host dashboard.

## Mạch trình bày nối với demo DNSViz

“Ở demo 1, DNSViz giúp đọc chuỗi tin cậy của một tên miền đã triển khai. Bây giờ chúng ta mở một hệ thống riêng để thấy các bản ghi đó được tạo và nối với nhau thế nào, rồi chủ động sửa phản hồi để thử resolver.”

Đi nhanh qua sáu bước: DNSKEY → RRSIG → DS → trust anchor; chỉ mở một cặp DS/DNSKEY và một RRSIG(A) khi giải thích. Sau đó chạy baseline → attack → recovery ở chế độ theo truy vấn thật. DNSSEC xác thực dữ liệu DNS; không mã hóa DNS, không thay thế HTTPS và không bảo vệ nội dung của website đã bị xâm nhập.

## Đối chiếu lý thuyết

- [RFC 4034 §5.1.4](https://www.rfc-editor.org/rfc/rfc4034.html#section-5.1.4): DS digest bao gồm canonical owner name và DNSKEY RDATA.
- [RFC 4035 §2](https://www.rfc-editor.org/rfc/rfc4035.html#section-2): ký và phục vụ zone, DNSKEY/RRSIG/DS.

KSK ký **RRset DNSKEY**, không chỉ “ký ZSK”. ZSK ký RRset dữ liệu để tạo RRSIG, không phải “ký bản ghi RRSIG”. Phân vai KSK/ZSK là cách triển khai của lab, không phải mọi hệ thống DNSSEC đều bắt buộc dùng hai khóa riêng.

## Kiểm tra

Backend: `python -m unittest discover -s tests/dashboard -q`.

Kiểm tra public artifact trong authority (không mount khóa riêng):

```powershell
Get-Content -Raw tests/integration_setup.py | docker compose exec -T authority python3 -
```

Browser: `node tests/check_setup_walkthrough.cjs` (Playwright + Edge; đặt `LAB_URL` nếu không dùng cổng 18767). Bao gồm sáu bước, artifact thật, khóa dùng lại, Terminal chỉ điền lệnh, fullscreen/mobile, reduced motion, lỗi 409/đọc lại và không tự gửi POST.
