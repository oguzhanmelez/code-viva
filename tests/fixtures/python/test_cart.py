from cart import countdown, shipping


# The boundary (exactly 500) is deliberately untested.
def test_small_cart_pays():
    assert shipping(100) == 40


def test_large_cart_is_free():
    assert shipping(900) == 0


def test_countdown():
    assert countdown(3) == [3, 2, 1]
