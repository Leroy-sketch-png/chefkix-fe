export const optionScienceCopy = {
	en: {
		toggle: 'Explore the science for this option',
		intro:
			'Compare recorded composition, not a prediction of taste or cooking performance.',
		presence:
			'A shared compound is recorded in both food profiles. Presence does not tell us its amount or whether it produces the same flavor.',
		empty:
			'No shared compounds were found in the eligible records compared. Missing records do not prove absence.',
		unknown:
			'The exact food pair could not be verified. There is no reliable compound comparison to show.',
		nutrition:
			'Nutrition values are reported per 100 g where available, not per recipe serving. Actual amounts depend on the quantity used.',
		nutritionUnknown:
			'A comparable nutrition profile is not available here. Missing values are not zero.',
		boundary:
			'Composition alone cannot establish recipe fit or allergen safety.',
	},
	vi: {
		toggle: 'Tìm hiểu khoa học của lựa chọn này',
		intro:
			'So sánh thành phần được ghi nhận, không dự đoán hương vị hay kết quả nấu.',
		presence:
			'Hợp chất chung được ghi nhận trong cả hai hồ sơ thực phẩm. Sự hiện diện không cho biết hàm lượng hay liệu hương vị có giống nhau.',
		empty:
			'Không tìm thấy hợp chất chung trong các bản ghi đủ điều kiện đã so sánh. Thiếu bản ghi không chứng minh hợp chất không có mặt.',
		unknown:
			'Chưa xác minh được chính xác cặp thực phẩm. Không có so sánh hợp chất đáng tin cậy để hiển thị.',
		nutrition:
			'Giá trị dinh dưỡng được báo cáo trên 100 g nếu có, không phải mỗi khẩu phần món ăn. Lượng thực tế phụ thuộc vào lượng sử dụng.',
		nutritionUnknown:
			'Chưa có hồ sơ dinh dưỡng tương đương để so sánh. Giá trị thiếu không có nghĩa là bằng không.',
		boundary:
			'Chỉ thành phần không đủ để xác định mức độ phù hợp với món ăn hoặc độ an toàn dị ứng.',
	},
} as const

export function getOptionScienceCopy(locale: string) {
	return optionScienceCopy[
		locale.toLowerCase().split('-')[0] === 'vi' ? 'vi' : 'en'
	]
}
