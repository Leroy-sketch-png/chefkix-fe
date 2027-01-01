# Cook Now kiểm tra dị ứng ra sao?

**20 tình huống thực tế trên 10 món** · Edge chạy Playwright trên [ChefKix local](http://localhost:3300/cook) · Giao diện tiếng Việt · Tài khoản demo đã đăng nhập · Dữ liệu MongoDB `0e3cfc6a48ba`.

[Bảng 20 ca](cook-now-allergens/20-ca.csv) · [82 lượt đối chiếu và nguồn chi tiết](cook-now-allergens/82-luot-doi-chieu.csv) · [Bảng tra 15 nhóm trên 229 nguyên liệu, tải về và mở trong trình duyệt](cook-now-allergens/tra-di-ung.html)

## Kết quả chính

Hồ sơ thử yêu cầu tránh **sữa, trứng, mè và đậu nành**. Với 52 lượt ứng viên do hệ thống lấy ra, cả 30 lượt bị chặn hoặc đang chờ xác minh đều có nút bị khóa trên giao diện. Không phát hiện ứng viên bị chặn mà vẫn chọn được trong 20 ca này. Phép thử dừng ở trạng thái thẻ và nút, chưa lưu thay đổi công thức hay thử ăn.

| Phạm vi | Chặn | Chờ xác minh | Qua có giới hạn |
|---|---:|---:|---:|
| 52 lượt ứng viên tự động trong 20 ca | 10 | 20 | 22 |
| 20 lần nhập tên riêng ban đầu, mỗi ca một lần | 10 | 5 | 5 |
| 6 lượt bổ sung thành phần hoặc đặt lại | 3 | 2 | 1 |
| 4 lần nhập lại tên khi hồ sơ trống | 0 | 0 | 4 |

Mỗi ứng viên tự động được đếm một lần theo tên trong từng ca. Một tên có thể lặp lại ở món khác. Các lượt nhập riêng kiểm tra thành phần ngay trong hộp thoại, không thay đổi danh sách gợi ý. Không cộng hai luồng để tính tỷ lệ gợi ý thành công. Đây cũng là bộ khác với 624 ứng viên của bài phát lại lịch sử.

**Chặn** khi phát hiện thành phần xung đột. **Chờ** khi thiếu thông tin về công thức, nhãn hoặc dạng sản phẩm. Cả hai đều không cho chọn. **Qua có giới hạn** chỉ có nghĩa là chưa tìm thấy xung đột trong phạm vi hồ sơ và dữ liệu đang xét. Khi hồ sơ trống, không có cơ sở đối chiếu cá nhân. Tình trạng tiếp xúc chéo vẫn chưa xác minh trong cả 82 lượt.

## Cách kiểm tra ngay trên web

Mở [Cook Now](http://localhost:3300/cook) trong phiên đang nấu. Mở **Tất cả nguyên liệu**, chọn bước rồi bấm **Tìm nguyên liệu thay thế**. Mở **Kiểm tra dị ứng cho nguyên liệu khác**, nhập tên rồi bấm **Kiểm tra**. Mục **Xem căn cứ và nguồn** cho biết thành phần và liên kết. Với thẻ qua bước đối chiếu, mở **Chi tiết các nhóm và nguồn phân loại** để xem 15 nhóm.

* **Ghee** luôn được nhận diện có nguồn sữa. Khi hồ sơ tránh sữa, nút bị khóa. Khi hồ sơ trống, ứng dụng vẫn ghi nhóm sữa và nói rõ chưa đối chiếu cá nhân. [Ảnh bị chặn](cook-now-allergens/05-lookup.png) · [Ảnh cùng tên khi hồ sơ trống](cook-now-allergens/pair-05-lookup.png). Có thể đối chiếu danh sách của [FARE về sữa](https://www.foodallergy.org/living-food-allergy/food-allergy-essentials/common-allergens/milk) và [FSA, phần 1, đoạn 64](https://www.gov.uk/government/publications/food-allergen-labelling-and-information-requirements-technical-guidance/food-allergen-labelling-and-information-requirements-technical-guidance).
* **Tahini + soy sauce** cho thấy hai đường liên kết, tahini với mè và nước tương với đậu nành. [Ảnh kiểm tra hai nhóm](cook-now-allergens/09-lookup.png) · [FARE về mè](https://www.foodallergy.org/living-food-allergy/food-allergy-essentials/common-allergens/sesame) · [FARE về đậu nành](https://www.foodallergy.org/living-food-allergy/food-allergy-essentials/common-allergens/soy).
* **Oat milk** và **garlic paste** ban đầu cần xác minh. Khi nhập nhãn giả định có “nước, bột whey”, cả hai chuyển thành chặn sữa. Dữ liệu do người thử nhập để kiểm tra logic, không kết luận các sản phẩm này luôn có whey. [Ảnh nhận diện whey](cook-now-allergens/03-whey.png) · [FDA về whey và sodium caseinate](https://www.fda.gov/consumers/consumer-updates/have-food-allergies-read-label).
* **Hummus** có tahini bị chặn do mè. Sau khi đặt lại, chỉ trả lời không có tahini vẫn chưa đủ. Hệ thống cho qua có giới hạn sau khi khai thêm tỏi, dầu ô liu, nước, muối và xác nhận danh sách đầy đủ. Không xác minh được nhãn thực tế bằng lời khai này.
* **Eggplant** không bị chặn chỉ vì có chữ “egg”. Bột hạnh nhân và sò điệp vẫn nhận diện đúng nhóm riêng dù hồ sơ bốn nhóm không yêu cầu tránh hai nhóm này.

## Chi tiết từng ca

Cột ba số lần lượt là **chặn / chờ / qua** của các ứng viên tự động. Cột nhập riêng là phép thử độc lập trong cùng hộp thoại. Dấu — ở cột thẻ nghĩa là chưa hiện thẻ gợi ý có thể xem khi quan sát, kể cả khi có nguyên liệu qua bước dị ứng.

| Ca | Món · bước | Nguyên liệu gốc | Chặn / chờ / qua | Thẻ hiện | Tên nhập riêng | Kết quả nhập riêng |
|---|---|---|---|---|---|---|
| 01 | Korean Fried Chicken · 5 | Honey | 0 / 0 / 2 | — | Maple syrup | Qua có giới hạn |
| 02 | Korean Fried Chicken · 5 | Soy sauce | 1 / 2 / 0 | — | Tamari | Chặn · Đậu nành |
| 03 | Overnight Oats · 1 | Milk | 0 / 3 / 0 | — | oat milk | Chờ xác minh → Chặn · Sữa |
| 04 | Overnight Oats · 1 | Greek yogurt | 1 / 1 / 0 | — | Sour cream | Chặn · Sữa |
| 05 | Banana Bread · 2 | Butter | 1 / 0 / 2 | Dầu dừa | Ghee | Chặn · Sữa |
| 06 | Banana Bread · 2 | Eggs | 0 / 2 / 3 | — | eggplant | Qua có giới hạn |
| 07 | Banana Bread · 3 | Flour | 0 / 1 / 2 | Bột dừa | Almond flour | Qua có giới hạn |
| 08 | Bibimbap · 4 | Gochujang | 1 / 0 / 0 | — | Sriracha + miso (2:1) | Chặn · Đậu nành |
| 09 | Bibimbap · 1 | Spinach | 0 / 0 / 2 | — | tahini + soy sauce | Chặn · Mè, Đậu nành |
| 10 | Pad Thai · 2 | Fish sauce | 2 / 1 / 0 | — | Soy sauce + pinch salt | Chặn · Đậu nành |
| 11 | Pad Thai · 3 | Shrimp | 0 / 0 / 1 | — | Scallops | Qua có giới hạn |
| 12 | Peri-Peri Chicken · 2 | Chicken | 1 / 0 / 1 | — | tofu | Chặn · Đậu nành |
| 13 | Peri-Peri Chicken · 1 | Garlic | 0 / 1 / 2 | — | hummus | Chờ → chặn mè → đặt lại → chờ → qua |
| 14 | Peri-Peri Chicken · 1 | Olive oil | 0 / 1 / 1 | — | sesame oil | Chặn · Mè |
| 15 | Greek Moussaka · 3 | Milk | 0 / 3 / 0 | — | coconut milk | Chờ xác minh |
| 16 | Garlic Fried Rice · 1 | Garlic | 0 / 1 / 2 | — | garlic paste | Chờ xác minh → Chặn · Sữa |
| 17 | Garlic Fried Rice · 2 | Soy sauce | 1 / 2 / 0 | — | coconut aminos | Chờ xác minh |
| 18 | Dumplings (Jiaozi) · 2 | Ginger | 0 / 0 / 2 | — | Ground ginger | Qua có giới hạn |
| 19 | Butter Chicken · 3 | Butter | 1 / 0 / 2 | — | sodium caseinate | Chặn · Sữa |
| 20 | Butter Chicken · 3 | Heavy cream | 1 / 2 / 0 | — | mayonnaise | Chặn · Trứng |

**Đối chứng hồ sơ** giữ nguyên món, bước, nguyên liệu gốc và tên nhập ở ca 02, 05, 09, 20. Cả tamari, ghee, tahini kèm nước tương và mayonnaise vẫn có cùng nhóm nhận diện. Khi bỏ hạn chế, cả bốn chuyển từ chặn sang qua có giới hạn. Đây là đối chứng theo hồ sơ demo, không dùng để suy rộng ra mọi người dùng. [FARE về trứng và mayonnaise](https://www.foodallergy.org/living-food-allergy/food-allergy-essentials/common-allergens/egg).

## Điều còn vướng khi demo

* 12/20 ca có ít nhất một ứng viên qua kiểm tra dị ứng. Chỉ hai ca hiện thẻ gợi ý, đều từ luồng dự phòng. Ca 05 có dầu dừa với lượng **0,509 cup** theo bước dùng 115 g bơ. Ca 07 có bột dừa, thiếu hướng dẫn đã xác minh cho bước đó. Mười ca còn lại có ứng viên qua nhưng chưa hiện thẻ. Tám ca không có ứng viên đủ điều kiện.
* Endpoint xếp hạng trả **HTTP 429 trong 18/20 ca**. Hai ca HTTP 200 cũng không có xếp hạng thành công. Ca 08 dừng trước khi gọi mô hình do ứng viên duy nhất bị chặn. Ca 19 mô hình từ chối gợi ý. Chưa xác định giới hạn phát sinh ở lớp nào. Không dùng kết quả này để khẳng định chất lượng xếp hạng hoặc ưu thế an toàn so với AI.
* Bốn ca 01, 09, 11 và 18 ban đầu hết thời gian đợi do trình kiểm thử chưa tính đến danh sách thẻ trống. Đã sửa cách chờ và chạy lại bốn ca trên web thật. Báo cáo giữ kết quả cuối của mỗi ca. Không giả lập API hay thay kết quả từ máy chủ.
* Cả 4 đợt chạy đều kiểm tra lại cài đặt, đóng các phiên thử mới và giữ nguyên tiến độ phiên có sẵn. Lịch sử demo có thể còn các phiên đánh dấu đã bỏ. Không thử mua, nấu, lưu thay thế hay kiểm chứng lâm sàng.

## Kiểm tra bổ sung và thay đổi trong mã

Luồng tra cứu dùng dữ liệu thành phần trên cùng bản đồ thị cho Scan và Cook Now. Công cụ API kiểm tra 284 cặp, 236 tên gồm 229 nút và 7 tên đích có bảng tra riêng. Với hồ sơ bốn nhóm, 36 tên bị chặn, 55 tên cần xác minh và 145 tên qua có giới hạn. **15/15** ca dương tính, mỗi nhóm một ví dụ, đều bị chặn. **8/8** cặp cùng đầu vào cho kết quả khớp giữa Scan và API chính sách Cook Now. Các phép kiểm này không phải 20 ca trên trình duyệt.

Sau lượt chạy web, một test giao diện phát hiện trường hợp mô phỏng dịch vụ gợi ý báo nguy cơ rõ ràng nhưng tra nguyên liệu lại cho qua. Đã bổ sung khóa ưu tiên cảnh báo và ẩn lượng dùng trong trường hợp này. Test giao diện xác nhận nút bị khóa. Không quan sát thấy trường hợp mâu thuẫn đó trong 20 ca gốc.

Bộ hồi quy liên quan trên nhánh tích hợp có 395 test dịch vụ AI đạt, bỏ qua 1 do thiếu bộ dữ liệu đồ thị nghiên cứu. Java đạt 44 test. Giao diện đạt 272 test trong 20 bộ, bỏ qua 2 test ngăn chọn dạng lỏng đã được đánh dấu từ trước.

Kiểm tra kiểu TypeScript cũng đạt. Đã mở bảng tra ngoại tuyến trong Edge và kiểm đủ 3.435 kết quả. Lần build Docker frontend bổ sung được dừng sau khi demo phản hồi chậm. Trang Cook Now sau đó trả HTTP 200. Kết quả trình duyệt ở trên thuộc bản demo đang chạy, chưa xác nhận triển khai bản vá xử lý xung đột mới trên container.

Sau bộ 20 ca, lần thử chạy lại riêng ca 05 đã dừng trước thao tác vì phiên demo có sẵn đang ở món khác. Đã tách công cụ để dùng tài khoản thử riêng cho mọi món, chạy lại ca 05 thành công và kiểm tra việc phục hồi. Kết quả bổ sung này không tính vào bảng 20 ca.

## Chạy lại trên môi trường demo riêng

Cần dữ liệu món và mã công thức trùng bộ ca, Edge, Playwright và frontend tại `localhost:3300`. Đặt biến môi trường `CHEFKIX_DEMO_PASSWORD` của tài khoản demo và `CHEFKIX_GRAPH_REVISION` bằng mã bản phát hành đã duyệt trong terminal chạy thử. Bộ chạy lại dùng riêng tài khoản demo `chef_minh` có hồ sơ trống và không có phiên hoạt động, kể cả cho Banana Bread. Trình thử tạm cập nhật tùy chọn trên tài khoản này, tạo và bỏ các phiên thử, rồi phục hồi và kiểm tra lại. Không dùng tài khoản cá nhân hoặc chạy song song.

Từ thư mục frontend chạy lần lượt hai lệnh sau. Tệp JSON và ảnh nằm dưới `../output/cook-now-20/live` nếu không cấu hình thư mục riêng bằng `CHEFKIX_AUDIT_RUN`.

```sh
node scripts/verify-cook-now-allergens.cjs
node scripts/verify-cook-now-allergens.cjs --no-profile
```

Để chạy riêng ca ghee với một phiên Banana Bread tạm, dùng `node scripts/verify-cook-now-allergens.cjs --case=05`. Có thể đặt thư mục kết quả riêng để giữ dữ liệu của lần trước.

Công cụ đối chiếu API nằm ở `chefkix-monolith/tools/ingredients/verify-evidence-rules-live.py`. Công cụ API riêng này cần hai repo backend và AI nằm cùng cấp, tài khoản `testuser` có hồ sơ tránh sữa và phiên Banana Bread đang mở. Truyền mã đồ thị qua `CHEFKIX_EXPECTED_GRAPH_REVISION` trong terminal Python, để trống `CHEFKIX_GRAPH_REVISION` cho phần so sánh với dữ liệu ngoại tuyến.

Mã đồ thị được kiểm thử là `0e3cfc6a48ba8d9bac92a5fcc4f66d6d781d7291edf358b00a0565cf611b5232`.
