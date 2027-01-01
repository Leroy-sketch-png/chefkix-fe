# Cook Now khi dịch vụ xếp hạng tạm ngừng

**20 ca trên 10 món tại [ChefKix local](http://localhost:3300/cook) · 01/01/2027 · Edge, giao diện tiếng Việt.** Dùng phiên đăng nhập thật, gọi dịch vụ đang chạy và đọc đồ thị MongoDB. Mã bản dữ liệu là `0e3cfc6a48ba8d9bac92a5fcc4f66d6d781d7291edf358b00a0565cf611b5232`. Không mô phỏng phản hồi mạng trong lượt chạy trình duyệt.

[Chi tiết 20 ca](20-ca.csv) · [Đối chiếu 52 lượt ứng viên](52-ung-vien.csv) · [Ảnh thẻ khi bị giới hạn](01-panel.png)

## Trước và sau

| Chỉ số | Trước | Sau |
|---|---:|---:|
| Lần trả HTTP 429 tới giao diện | 18/20 | 0/20 |
| Ca có ít nhất một lựa chọn qua đối chiếu | 12/20 | 12/20 |
| Ca có thẻ gợi ý | 2/20 | 12/20 |
| Ứng viên trùng dị ứng bị khóa | 10/10 | 10/10 |
| Ứng viên thiếu căn cứ bị khóa | 20/20 | 20/20 |
| Lượt ứng viên qua chính sách | 22/52 | 22/52 |
| Ca nhận xếp hạng thành công từ mô hình | 0/20 | 0/20 |

Hồ sơ thử tránh sữa, trứng, mè và đậu nành. Mục “Gợi ý tham khảo từ công thức” tự mở trong 20/20 ca. Mười hai ca có thẻ đầu tiên và tổng cộng 10 thẻ bổ sung trong “Lựa chọn khác”. Đã bấm mở và kiểm tra các thẻ bổ sung. Cả 22 tên hiển thị đều khớp cạnh đã gửi và có quyết định `allow_bounded` từ backend. Đây là số lượt theo tên trong từng ca, có thể lặp nguyên liệu hoặc có tên đồng nghĩa.

Tám ca không đủ điều kiện đều hiển thị lý do kèm các lựa chọn bị khóa. So với lần trước, 52/52 quyết định trên ứng viên tự động và 26/26 lần nhập tên hoặc bổ sung thành phần không đổi. Bốn lần kiểm tra lại với hồ sơ trống cũng đạt. Chưa thử lưu vào công thức, thử nấu hay xác minh tiếp xúc chéo.

## Lỗi 429 ở đâu?

Log dịch vụ AI cho thấy cả Gemini và Groq bị giới hạn, sau đó bộ định tuyến chờ 60 giây. Log chưa cho biết chính xác giới hạn theo phút, ngày hay loại hạn mức nào. Bản cũ chỉ hiển thị dự phòng nếu có tín hiệu khớp kỹ thuật rất cụ thể hoặc hướng dẫn cục bộ. Danh sách trống có thể làm mục tham khảo thu gọn. Ngoài ra, trước đây thẻ đứng đầu có thể bị loại sau khi giao diện đã chia nhóm.

Bản mới kiểm tra danh sách theo hồ sơ trước khi gọi nhà cung cấp. Nếu dịch vụ tạm ngừng, backend lấy giao giữa các ứng viên được gửi cho bước nấu và các cạnh đi ra đúng chiều trên graph. Chỉ ứng viên đạt kiểm tra mới được trả về dưới dạng `graph_reference`. Giao diện kiểm tra lại từng kết quả theo người dùng và bước nấu, loại xung đột trước khi đếm thẻ, ghi rõ AI chưa xếp hạng và yêu cầu người dùng xác nhận. Không dùng điểm AI giả định hay tỷ lệ cũ trên cạnh làm hướng dẫn. Khi mô hình chủ động từ chối, yêu cầu làm rõ, hoặc khi không đọc được hồ sơ, hệ thống không dùng lỗi đó để mở khóa lựa chọn.

Trong 20 ca sau triển khai, **1 ca** gặp giới hạn từ nhà cung cấp và chuyển qua graph, **11 ca** dùng graph trong thời gian chờ, **8 ca** dừng trước mô hình do không có ứng viên đủ căn cứ. Ca mật ong chạy thử trước bộ chính đã kích hoạt thời gian chờ ban đầu. 20 phản hồi HTTP 200 ở ứng dụng gồm cả kết quả không gợi ý. Hạn mức bên ngoài chưa được tăng.

## Lượng dùng và cách dùng vẫn có giới hạn

Đã gọi lại API bằng đúng món, bước và bốn nhóm dị ứng cho [22 lượt được hiển thị](22-huong-dan.csv). Nội dung lượng và trạng thái cách dùng khớp cả 22 lượt trên trình duyệt. Chỉ 2 lượt tính được số lượng từ tỷ lệ đã xác minh, 1 lượt có ước tính, 3 lượt có lượng tham chiếu, 5 lượt thiếu lượng của bước và 11 lượt thiếu căn cứ. 10 lượt có câu hỏi để thu thập thêm dữ liệu. Có câu hỏi không bảo đảm tính được số cuối cùng.

Về cách dùng, 5 lượt có hướng dẫn tham chiếu đã rà, 5 lượt có quy trình do hệ thống tính, 2 lượt chỉ có mốc an toàn theo nguồn, 1 lượt có giới hạn của nguồn và 9 lượt chưa có cách dùng đã xác minh. Các con số chỉ mô tả 22 lượt trong mẫu, không đại diện toàn bộ graph.

**Ca 16, Garlic Fried Rice.** Công thức ghi 8 tép tỏi cho toàn món. Bước 1 không có lượng riêng và yêu cầu gắp một nửa làm topping sau khi chiên. Bộ đọc bắt từ “half”, nên trả về trạng thái `partial_or_ambiguous_step_use`. Chưa phân biệt được chia phần sau khi nấu và chia lượng đầu vào. Bước 2 còn nhắc đến dầu tỏi.

Thử truyền thẳng 2 tép nhỏ vào hai ngữ cảnh khác nhau. Với nêm súp, backend tính được ¼ thìa cà phê bột tỏi theo mức ⅛ thìa cho mỗi tép nhỏ. Với chiên tỏi lát giòn, cùng lượng này không có tỷ lệ áp dụng. Quy tắc cho vị tỏi không xác minh được tác dụng tạo lát giòn. [NDSU Extension, FN198](https://www.ndsu.edu/agriculture/extension/publications/ingredient-substitutions). Với tỏi đổi sang hành tím, graph có cạnh nhưng chưa có hướng dẫn đối chứng. Hệ số cũ 1,5 không được dùng để tính. Bản sửa lỗi 429 không thay đổi các quy tắc đó.

## Kiểm tra nhãn garlic paste

Đây là ô tùy chọn dành cho sản phẩm có công thức chưa rõ. Hệ thống chép lại nội dung đã nhập để người dùng sửa nếu cần. Thử riêng ca 16 trên web cho thấy trạng thái ban đầu cần xác minh. Sau khi nhập [olive](16-olive.png), ô giữ nguyên chữ đó và nút đối chiếu lại bị vô hiệu khi chưa sửa nội dung. Kết quả vẫn cần xác minh do chưa biết đầy đủ nhãn sản phẩm. Nhập [nước, bột whey](16-whey.png) chuyển sang chặn nhóm sữa. Đây là dữ liệu nhập thử, không có nghĩa mọi loại tỏi xay chứa whey. [Danh sách FARE về sữa](https://www.foodallergy.org/living-food-allergy/food-allergy-essentials/common-allergens/milk).

## Kết quả từng ca

Ba số tương ứng số ứng viên chặn, cần kiểm tra và qua trong phạm vi dữ liệu hiện có.

| Ca | Món · bước | Thay cho | Chặn / chờ / qua | Các thẻ trên web |
|---|---|---|---|---|
| 01 | Korean Fried Chicken · 5 | Honey | 0 / 0 / 2 | Maple syrup, Agave nectar |
| 02 | Korean Fried Chicken · 5 | Soy sauce | 1 / 2 / 0 | Khóa tất cả |
| 03 | Overnight Oats · 1 | Milk | 0 / 3 / 0 | Khóa tất cả |
| 04 | Overnight Oats · 1 | Greek yogurt | 1 / 1 / 0 | Khóa tất cả |
| 05 | Banana Bread · 2 | Butter | 1 / 0 / 2 | Coconut oil, olive oil |
| 06 | Banana Bread · 2 | Eggs | 0 / 2 / 3 | Flax egg (1 tbsp ground flax + 3 tbsp water), flax eggs, applesauce |
| 07 | Banana Bread · 3 | Flour | 0 / 1 / 2 | coconut flour, Almond flour |
| 08 | Bibimbap · 4 | Gochujang | 1 / 0 / 0 | Khóa tất cả |
| 09 | Bibimbap · 1 | Spinach | 0 / 0 / 2 | Kale, Swiss chard |
| 10 | Pad Thai · 2 | Fish sauce | 2 / 1 / 0 | Khóa tất cả |
| 11 | Pad Thai · 3 | Shrimp | 0 / 0 / 1 | Scallops |
| 12 | Peri-Peri Chicken · 2 | Chicken | 1 / 0 / 1 | turkey |
| 13 | Peri-Peri Chicken · 1 | Garlic | 0 / 1 / 2 | Garlic powder, Shallot |
| 14 | Peri-Peri Chicken · 1 | Olive oil | 0 / 1 / 1 | Avocado oil |
| 15 | Greek Moussaka · 3 | Milk | 0 / 3 / 0 | Khóa tất cả |
| 16 | Garlic Fried Rice · 1 | Garlic | 0 / 1 / 2 | Garlic powder, Shallot |
| 17 | Garlic Fried Rice · 2 | Soy sauce | 1 / 2 / 0 | Khóa tất cả |
| 18 | Dumplings (Jiaozi) · 2 | Ginger | 0 / 0 / 2 | Ground ginger, Galangal |
| 19 | Butter Chicken · 3 | Butter | 1 / 0 / 2 | Coconut oil, olive oil |
| 20 | Butter Chicken · 3 | Heavy cream | 1 / 2 / 0 | Khóa tất cả |

## Cách kiểm chứng

Chạy theo hướng dẫn ở [báo cáo gốc](../cook-now-allergen-audit.md) với bộ ca giống lần trước. Để kiểm riêng ảnh nhập nhãn, dùng `node scripts/verify-cook-now-allergens.cjs --case=16 --label-check --full-panel` tại thư mục frontend. Mỗi lần chạy nên dùng tên thư mục riêng qua `CHEFKIX_AUDIT_RUN`. Các phiên tạm do bộ thử tạo đã được bỏ và cài đặt ban đầu đã được khôi phục. Lịch sử tài khoản demo có thể còn các phiên đã bỏ.

Dịch vụ AI đạt 401 test và bỏ qua 1 test thiếu dữ liệu nghiên cứu. Giao diện đạt 301 test và bỏ qua 2 test có sẵn. Kiểm tra TypeScript riêng đã đạt. Hai container của bản demo có nhãn `cook-graph-v7`. Dịch vụ local có bộ định tuyến Gemini và Groq riêng. Nhánh mã nguồn dùng bộ định tuyến được cấu hình của từng môi trường.
