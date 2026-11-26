# Mốc 1: root lab → test. → demo.test.

Nhánh `feature/chain-of-trust` triển khai lõi DNS cho dashboard khám phá. Commit Overview/Terminal `f058185` được giữ ở checkout `C:\OPERATING_SYSTEM\DNSSEC`; mốc này nằm trong worktree riêng `C:\OPERATING_SYSTEM\DNSSEC-chain-of-trust`, đã cập nhật điểm gốc lên commit UI `f058185`, giữ toàn bộ thay đổi backend chưa commit. Không copy, xóa hoặc commit thay đổi UI của checkout kia.

## Khác biệt trọng tâm

Trước đây Unbound dùng stub-zone để hỏi thẳng relay và tin trực tiếp DNSKEY của `demo.test`. Bản này dùng root hints của lab, chỉ tin KSK root và tự đi qua delegation. DS của `test.` nằm trong root; DS của `demo.test.` nằm trong `test.`. Cả ba zone được ký bằng ECDSAP256SHA256, dùng NSEC.

```text
                       root . (.11)
                    DS(test.) + delegation
                             ↓
                       TLD test. (.12)
                 DS(demo.test.) + delegation
                             ↓
client → resolver → relay (.20) → BIND demo.test. (.10)
          .30/.40                           www → web-good (.80)
                         sửa A, giữ RRSIG       → web-fake (.90)
```

Sơ đồ trên là cấu trúc, không phải trace của một truy vấn cụ thể. Trong truy vấn lạnh, resolver hỏi root rồi TLD, sau đó tới relay phục vụ zone con. Địa chỉ glue ở cha và A của nameserver trong zone con đều là relay `.20`, tránh resolver học IP `.10` rồi đi vòng qua điểm can thiệp. BIND vẫn có thể được hỏi trực tiếp tại `.10` để đối chứng.

| Thành phần | Đuôi IP | Chức năng |
|---|---|---|
| root | .11 | Authoritative zone `.` riêng của lab |
| tld | .12 | Authoritative zone `test.` |
| authority | .10 | Authoritative zone `demo.test.` |
| tamper | .20 | Chuyển tiếp tới authority; sửa A của www khi bật |
| secure | .30 | Unbound validator + iterator, tin KSK root lab |
| plain | .40 | Unbound iterator, cùng hệ delegation, không xác thực |
| web-good / web-fake | .80 / .90 | HTTP nội bộ để quan sát đích truy cập |

`lab/topology.py` tập trung địa chỉ runtime. Biến `LAB_NETWORK_PREFIX` được truyền qua Compose cho initializer, relay và worker. Mặc định vẫn `172.30.53`; test riêng dùng `172.31.53`. Dữ liệu ký, khóa, trust anchor và trạng thái đều thuộc volume của từng Docker project.

## Chạy bản thử nghiệm riêng

Trong PowerShell, giữ nguyên các biến này cho các lệnh của phiên kiểm tra:

```powershell
cd C:\OPERATING_SYSTEM\DNSSEC-chain-of-trust
$env:LAB_NETWORK_PREFIX = '172.31.53'
$env:DNS_IMAGE = 'dnssec-chain:local'
$env:WEB_GOOD_PORT = '18081'
$env:WEB_FAKE_PORT = '18082'
$env:COMPOSE_PROJECT_NAME = 'dnssec-chain-lab'
docker compose -p dnssec-chain-lab config --quiet
docker compose -p dnssec-chain-lab up -d --build
docker compose -p dnssec-chain-lab ps
```

Các biến chỉ áp dụng phiên PowerShell, không phải thay đổi cấu hình Windows toàn cục. Không chạy cùng subnet/cổng với project trình diễn cũ. Dashboard review chạy tại `http://localhost:18767/`, nối đúng project này. Overview có hai chế độ sơ đồ Đường truy vấn / Chuỗi tin cậy; Terminal là màn hình thứ hai, nhập được @root, @tld, root DNSKEY và DS ở cha. Các nút ở sơ đồ chỉ điền lệnh, không tự chạy. Các bài khám phá mới chưa thành action chính thức. Domain `itscharlotte.tech` chưa cập nhật.

Các ví dụ có địa chỉ bắt đầu bằng `@` phải đặt trong dấu nháy khi gõ PowerShell:

```powershell
docker compose -p dnssec-chain-lab exec -T authority dig '@172.31.53.11' test. DS +dnssec
docker compose -p dnssec-chain-lab exec -T authority dig '@172.31.53.12' demo.test. DS +dnssec
docker compose -p dnssec-chain-lab exec -T authority dig '@172.31.53.10' demo.test. DNSKEY +dnssec
docker compose -p dnssec-chain-lab exec -T authority dig '@172.31.53.30' www.demo.test A +dnssec
docker compose -p dnssec-chain-lab exec -T authority dig '@172.31.53.40' www.demo.test A +dnssec
```

Truy vấn secure hợp lệ phải có `NOERROR`, cờ `ad`, IP `.80`. Hỏi trực tiếp authoritative để thấy DS/DNSKEY là thu dữ liệu đối chứng, chưa tự chứng minh tính tin cậy.

## Các file cần hiểu

| File | Thay đổi |
|---|---|
| `compose.yaml` | Thêm root/TLD, network prefix/image/port cấu hình được, resolver chờ đủ hierarchy |
| `lab/topology.py` | Địa chỉ và tên zone dùng chung cho runtime |
| `lab/init_dnssec.py` | Giữ khóa, sinh DS, ký từ zone con lên cha, kiểm tra chữ ký, công bố anchor root và root hints |
| `lab/conf/named-root.conf`, `named-tld.conf` | BIND authoritative riêng cho từng tầng, có query log |
| `lab/conf/unbound-common.conf` | Root hints nội bộ; bỏ stub-zone đi thẳng demo.test |
| `lab/conf/secure.conf` | Validator + iterator, anchor file hiện chứa khóa root |
| `lab/conf/plain.conf` | Iterator, cùng root hints; không thêm validator |
| `lab/dns_probe.py` | Hỏi được root/TLD và DS, NS, SOA, RRSIG, NSEC; answers phản ánh đúng loại được hỏi |
| `dashboard/config.py`, `services/docker_runner.py` | Health gồm root/TLD, flush phạm vi root khi chuẩn bị bài |
| `tests/integration_chain.py` | Nghiệm thu Docker và đối chứng DS sai được ký hợp lệ |

Initializer xuất ba zone đã ký vào `/signed`, cấu hình Unbound đã điền subnet vào `/trust/unbound-common.conf`, root hints vào `/trust/root.hints`, khóa công khai root vào `/trust/anchor.key`. `/trust/chain.json` ghi serial, DS và SHA-256 của public keys để kiểm tra việc giữ khóa. File này không phải manifest toàn vẹn của evidence theo run_id.

## Khóa, chữ ký và refresh

Mỗi tầng có một cặp KSK và một cặp ZSK trong thư mục riêng dưới `/keys`. Nếu nâng cấp volume cũ có khóa `demo.test` nằm trực tiếp dưới `/keys`, initializer copy các cặp đầy đủ sang thư mục con, giữ nguyên bản gốc và quyền file. Thiếu private half thì phải tạo cặp thay thế cho vai trò đó; nhiều cặp đang hợp lệ cho cùng vai trò sẽ báo lỗi thay vì tự chọn.

`dnssec-signzone` ký với inception lùi một giờ và expiration khoảng 30 ngày. `dnssec-verify` kiểm tra từng zone trước khi công bố file signed. SOA serial tăng ngay cả khi hai lần refresh diễn ra trong cùng giây. Gia hạn không đồng nghĩa key rollover; mốc này chưa triển khai rollover tự động hoặc lịch refresh tự động.

Gia hạn trước khi hết hạn bằng initializer riêng, giữ nguyên mode hiện tại:

```powershell
docker compose -p dnssec-chain-lab run --rm --no-deps init python3 /app/init_dnssec.py --refresh-only
docker compose -p dnssec-chain-lab restart root tld authority secure plain
```

Thực hiện khi không có phép đo đang chạy. Khởi động init bình thường reset relay về normal; `--refresh-only` giữ nguyên mode. Restart resolvers sau refresh là cách rõ ràng để bỏ toàn bộ cache, gồm thông tin khóa/delegation. Health của resolver kiểm tra trạng thái daemon qua unbound-control; DNSSEC bogus là kết quả bài thực nghiệm, không phải container bị hỏng.

## Kiểm thử và bằng chứng

Ở máy hiện tại có thể dùng Python của checkout chính để kiểm thử worktree:

```powershell
C:\OPERATING_SYSTEM\DNSSEC\.venv\Scripts\python.exe -B -m unittest discover -s tests/dashboard -q
docker compose -p dnssec-chain-lab exec -T client python -m unittest discover -s /app/tests -q
C:\OPERATING_SYSTEM\DNSSEC\.venv\Scripts\python.exe -B tests/integration_chain.py --project dnssec-chain-lab
C:\OPERATING_SYSTEM\DNSSEC\.venv\Scripts\python.exe -B tests/dashboard/integration_api.py
```

Bài `integration_chain.py` chỉ dành cho project riêng và từ chối tên project `dnssec-visual-lab`. Nó thay DS trong fixture test, ký lại cha hợp lệ, restart DNS rồi phục hồi trong `finally`; không phải API tình huống mới cho dashboard. Không chạy đồng thời với một phép đo khác. Nếu bị tắt tiến trình cưỡng bức giữa bài, chạy lệnh refresh và restart ở trên để phục hồi dữ liệu chuẩn.

Các kiểm tra bắt buộc:

1. Restart resolver để cache lạnh; log riêng root và TLD phải có câu hỏi `www.demo.test IN A`. Đây là ngữ cảnh query log, chưa phải PCAP hoặc đối sánh packet theo run_id.
2. Hai DS của con khớp digest SHA-256 tính từ KSK con. Đây là đối chiếu digest độc lập; không tuyên bố đã theo dõi bước mật mã nội bộ của Unbound.
3. Baseline: hai nhánh tới `.80`, secure có AD.
4. Sửa A: plain tới `.90`, secure SERVFAIL và không HTTP.
5. Zone cha ký hợp lệ nhưng DS con sai: plain vẫn phân giải `.80`, secure SERVFAIL. Phép thử này xác nhận resolver không dùng đường tắt anchor demo.test.
6. Recovery: secure có AD và trở lại `.80`; fingerprint public keys không thay đổi, serial tăng sau refresh.
7. API/evidence cũ: thu access log, đối chiếu proof A/RRSIG, preview sandbox, lưu/đọc lại result đều còn hoạt động.

Kết quả chain integration lưu ở `evidence/runs/chain-*/chain-acceptance.json`, không đưa vào Git. Các ca unit cũng kiểm tra giữ khóa, import khóa cũ, thiếu private half, refresh giữ mode và glue đúng relay.

## GitFlow và mốc tiếp theo

Không có commit tự động. Mốc này commit riêng trong worktree chain; commit UI `f058185` đã có trong lịch sử nhánh; checkout chính vẫn giữ nguyên. Gợi ý message:

```text
feat(dns): add private root-to-zone DNSSEC trust chain
```

Sau review và merge vào develop, tiếp tục phần bài thực nghiệm/backend: DS sai thành action chính thức, chữ ký hết hạn, NXDOMAIN, reset chuẩn, schema và fingerprint. Sau đó mới thêm capture/đối chứng độc lập và mở rộng nội dung khám phá trong Overview/Terminal. Chưa có PCAP, bảng gói, checker chữ ký độc lập hoàn chỉnh hoặc giao diện sáu bài trong mốc này.

Tài liệu kỹ thuật đối chiếu: [Unbound configuration](https://unbound.docs.nlnetlabs.nl/en/latest/manpages/unbound.conf.html) cho root hints và trust anchor; [BIND DNSSEC](https://bind9.readthedocs.io/en/v9.18.42/chapter5.html) cho secure delegation và DS trong zone cha.


Browser regression mới: `node tests/check_chain_dashboard.cjs` (API 18767 đang chạy). Kiểm tra tab/bàn phím, prefill không POST, truy vấn root DNSKEY/DS thật, đích HTTP khi attack/recovery và mobile/reduced motion. Phần replay phía dưới chỉ minh họa phân đoạn client/resolver/zone con; root/TLD được thể hiện ở sơ đồ chính.
