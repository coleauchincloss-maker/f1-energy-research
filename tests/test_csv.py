from ers_lab.csvio import read_lap_csv, parse_iso_us


def test_plain_columns():
    out = read_lap_csv("t,speed,throttle,brake\n0,300,100,0\n0.27,301,100,False\n0.5,250,0,True\n")
    assert out["t"] == [0.0, 0.27, 0.5]
    assert out["brake"] == [0.0, 0.0, 100.0]


def test_openf1_dates():
    text = ("date,speed,throttle,brake,driver_number\n"
            "2025-09-06T14:51:56.184000+00:00,300,100,0,1\n"
            "2025-09-06T14:51:56.444000+00:00,302,100,0,1\n")
    out = read_lap_csv(text)
    assert out["t"][1] == 0.26


def test_parse_iso_us_offset():
    assert parse_iso_us("2025-01-01T01:00:00+01:00") == parse_iso_us("2025-01-01T00:00:00Z")
