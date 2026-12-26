package cart

import (
	"slices"
	"testing"
)

// The boundary (exactly 500) is deliberately untested.
func TestSmallCartPays(t *testing.T) {
	if Shipping(100) != 40 {
		t.Fatal("want 40")
	}
}

func TestLargeCartIsFree(t *testing.T) {
	if Shipping(900) != 0 {
		t.Fatal("want 0")
	}
}

func TestCountdown(t *testing.T) {
	if !slices.Equal(Countdown(3), []int{3, 2, 1}) {
		t.Fatal("want 3 2 1")
	}
}
