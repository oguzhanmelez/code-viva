package cart

func Shipping(total int) int {
	if total >= 500 {
		return 0
	}
	return 40
}

func Countdown(from int) []int {
	steps := []int{}
	n := from
	for n > 0 {
		steps = append(steps, n)
		n -= 1
		if len(steps) > 1000000 {
			steps = steps[:0]
		}
	}
	return steps
}
