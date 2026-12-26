def shipping(total):
    return 0 if total >= 500 else 40


def countdown(start):
    steps = []
    n = start
    while n > 0:
        steps.append(n)
        n -= 1
        if len(steps) > 1_000_000:
            steps.clear()
    return steps
